"""Train locally on generated data; choose checkpoint by validation, test once."""
import argparse
import copy
import hashlib
import json
import platform
import random
import re
from pathlib import Path

import numpy as np
import torch
from model import TokenClassifier
from torch.utils.data import DataLoader

ROOT = Path(__file__).resolve().parents[1]
SEED = 20261012
BATCH_SIZE = 128
LEARNING_RATE = 0.003
PAD_LABEL = -100  # cross_entropy's ignore_index; masks padding in loss and metrics.
UNKNOWN_TOKEN_ID = 1
SPLITS = ("train", "validation", "test")

NUMBER_PATTERN = re.compile(r"[0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?")


# Step 2: Treat numeric tokens as <number>; the runtime reads the actual amount later.
def numeric_key(value):
    # Generator serializes the keys as well via the shared TypeScript tokenizer contract.
    return "<number>" if NUMBER_PATTERN.fullmatch(value) else value


# Step 2: Convert normalized tokens and their target labels into vocabulary IDs.
def encode(rows, contract):
    """Map each row to (token ids, label ids) using the contract's vocabularies."""
    vocabulary = {value: index for index, value in enumerate(contract["vocabulary"])}
    labels = {value: index for index, value in enumerate(contract["labels"])}
    encoded = []
    for row in rows:
        token_ids = [vocabulary.get(numeric_key(token["normalized"]), UNKNOWN_TOKEN_ID) for token in row["tokens"]]
        label_ids = [labels[token["label"]] for token in row["tokens"]]
        encoded.append((token_ids, label_ids))
    return encoded


# Step 3: Pad queries to the batch's longest length and ignore padding in the loss.
def collate(rows):
    """Pad a batch to its longest sequence; padded label positions are ignored."""
    length = max(len(token_ids) for token_ids, _ in rows)
    ids = torch.zeros((len(rows), length), dtype=torch.long)
    targets = torch.full_like(ids, PAD_LABEL)
    for i, (token_ids, label_ids) in enumerate(rows):
        ids[i, :len(token_ids)] = torch.tensor(token_ids)
        targets[i, :len(label_ids)] = torch.tensor(label_ids)
    return ids, targets


# Step 6: Measure token accuracy, whole-query label accuracy and macro F1 without updates.
@torch.no_grad()
def evaluate(model, rows, label_count):
    model.eval()
    confusion = torch.zeros((label_count, label_count), dtype=torch.long)
    exact = total = 0
    for ids, targets in DataLoader(rows, batch_size=BATCH_SIZE, collate_fn=collate):
        predicted = model(ids).argmax(-1)
        mask = targets != PAD_LABEL
        pairs = targets[mask] * label_count + predicted[mask]
        confusion += torch.bincount(pairs, minlength=label_count ** 2).reshape(label_count, label_count)
        exact += int(((predicted == targets) | ~mask).all(1).sum())
        total += len(ids)

    correct = confusion.diag().double()
    precision = correct / confusion.sum(0).clamp(min=1)
    recall = correct / confusion.sum(1).clamp(min=1)
    f1 = 2 * precision * recall / (precision + recall).clamp(min=1e-12)
    supported = confusion.sum(1) > 0
    return {
        "tokenAccuracy": float(correct.sum() / confusion.sum()),
        "sequenceAccuracy": exact / total,
        "macroF1": float(f1[supported].mean()),
        "perLabelF1": f1.tolist(),
        "labelSupport": confusion.sum(1).tolist(),
        "examples": total,
    }


def serialize_weights(model):
    """Flatten the state dict to a little-endian float32 blob plus tensor index."""
    blob = bytearray()
    tensors = []
    restored = {}
    for name, tensor in model.state_dict().items():
        array = tensor.detach().cpu().numpy().astype("<f4")
        offset = len(blob)
        blob.extend(array.tobytes(order="C"))
        tensors.append({
            "name": name,
            "shape": list(array.shape),
            "byteOffset": offset,
            "byteLength": array.nbytes,
        })
        restored[name] = torch.from_numpy(np.frombuffer(blob[offset:], dtype="<f4").copy().reshape(array.shape))
    return bytes(blob), tensors, restored


def build_parity_fixtures(model, replica, parity_rows, contract):
    """Run sample queries through both models; any logit drift fails the export."""
    fixtures = []
    max_error = 0.0
    with torch.no_grad():
        for row, (token_ids, _) in zip(parity_rows, encode(parity_rows, contract)):
            inputs = torch.tensor([token_ids])
            logits = model(inputs)
            actual = replica(inputs)
            max_error = max(max_error, float((logits - actual).abs().max()))
            fixtures.append({
                "query": row["query"],
                "tokenIds": token_ids,
                "logits": logits[0].tolist(),
                "labelIds": logits[0].argmax(-1).tolist(),
            })
    return fixtures, max_error


def export_model(model, contract, output, parity_rows, version="0.1.0"):
    output.mkdir(parents=True, exist_ok=True)
    blob, tensors, restored = serialize_weights(model)

    replica = TokenClassifier(len(contract["vocabulary"]), len(contract["labels"]))
    replica.load_state_dict(restored)
    replica.eval()
    fixtures, max_error = build_parity_fixtures(model, replica, parity_rows, contract)
    if max_error != 0:
        raise RuntimeError(f"Export changed logits: {max_error}")

    manifest = {
        "formatVersion": 1,
        "id": "tiny-filter",
        "version": version,
        "architecture": {
            "type": "embedding-conv1d-relu-conv1d-relu-linear",
            "embeddingWidth": 24,
            "hiddenWidth": 32,
            "kernelSize": 3,
            "padding": 1,
            "paddingMaskAfterEachConv": True,
            "convConvention": "cross-correlation",
            "tensorLayout": "row-major; conv weights [out,in,kernel]",
        },
        "dtype": "float32",
        "byteOrder": "little-endian",
        "parameters": sum(p.numel() for p in model.parameters()),
        "weightsBytes": len(blob),
        "weightsSha256": hashlib.sha256(blob).hexdigest(),
        "contract": contract,
        "tensors": tensors,
        "exportParityMaxAbsoluteError": max_error,
    }
    (output / "weights.bin").write_bytes(blob)
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    (output / "parity.json").write_text(json.dumps(fixtures, indent=2) + "\n")
    return manifest


# Step 1: Load train/validation/test JSONL and verify their recorded SHA-256 hashes.
def load_splits(data_path, dataset_manifest):
    """Load each split after verifying its bytes against the manifest hash."""
    raw = {}
    for split in SPLITS:
        content = (data_path / f"{split}.jsonl").read_bytes()
        if hashlib.sha256(content).hexdigest() != dataset_manifest["splits"][split]["sha256"]:
            raise RuntimeError(f"Dataset hash mismatch: {split}")
        raw[split] = [json.loads(line) for line in content.splitlines()]
    return raw


# Step 1: Reject shared query or product-style values across dataset splits.
def ensure_disjoint(raw, key, what):
    """Fail if any value produced by `key` appears in more than one split."""
    sets = [{key(row) for row in raw[split]} for split in SPLITS]
    if any(sets[a] & sets[b] for a in range(len(sets)) for b in range(a + 1, len(sets))):
        raise RuntimeError(f"{what} overlap across splits")


# Step 1: Check query separation and, for v2 datasets, product-style separation.
def check_split_integrity(raw, dataset_manifest):
    ensure_disjoint(raw, lambda row: row["query"].lower().replace("’", "'"), "Queries")
    if dataset_manifest.get("version") == 2:
        ensure_disjoint(raw, lambda row: row["styleId"], "Styles")


def train(model, datasets, label_count, epochs):
    """Train for all epochs; return the state, epoch and history of the best validation macroF1."""
    # Step 5: Adam updates the learned weights with a learning rate of 0.003.
    optimizer = torch.optim.Adam(model.parameters(), lr=LEARNING_RATE)
    # Step 3: Shuffle training examples into batches of 128, padded by collate().
    loader = DataLoader(datasets["train"], batch_size=BATCH_SIZE, shuffle=True, collate_fn=collate,
                        generator=torch.Generator().manual_seed(SEED))
    best_score = -1
    best_epoch = 0
    best_state = None
    history = []

    for epoch in range(1, epochs + 1):
        model.train()
        losses = []
        for ids, targets in loader:
            optimizer.zero_grad()
            # Step 4: Predict a score for each label at each token position.
            logits = model(ids)
            # Step 5: Measure label errors, backpropagate them and update the weights.
            loss = torch.nn.functional.cross_entropy(logits.reshape(-1, label_count), targets.reshape(-1))
            loss.backward()
            optimizer.step()
            losses.append(float(loss.detach()))

        # Step 6: Evaluate each epoch on validation data; test data does not select weights.
        metrics = evaluate(model, datasets["validation"], label_count)
        mean_loss = sum(losses) / len(losses)
        history.append({"epoch": epoch, "loss": mean_loss, "validation": metrics})
        print(f"Epoch {epoch:02d}: loss={mean_loss:.4f}, "
              f"validation token={metrics['tokenAccuracy']:.4f}, sequence={metrics['sequenceAccuracy']:.4f}",
              flush=True)
        # Step 6: Keep a copy of the weights with the best validation macro F1.
        if metrics["macroF1"] > best_score:
            best_score, best_epoch, best_state = metrics["macroF1"], epoch, copy.deepcopy(model.state_dict())

    assert best_state is not None  # epochs >= 1, so at least one epoch was recorded
    return best_state, best_epoch, history


# Step 6: Record the selected model's validation/test results and synthetic-data provenance.
def build_report(args, best_epoch, history, exported, dataset_manifest, model, datasets, label_count):
    return {
        # Run configuration and selection.
        "seed": SEED,
        "epochs": args.epochs,
        "selectedEpoch": best_epoch,
        "selectionMetric": "validation macroF1",
        # Environment provenance.
        "device": "cpu",
        "python": platform.python_version(),
        "torch": torch.__version__,
        "numpy": np.__version__,
        "platform": platform.platform(),
        # Exported artifact.
        "parameters": exported["parameters"],
        "weightsBytes": exported["weightsBytes"],
        # Data and results.
        "dataset": dataset_manifest,
        "history": history,
        "validation": evaluate(model, datasets["validation"], label_count),
        "test": evaluate(model, datasets["test"], label_count),
        "limitations": [
            "Synthetic token-role evaluation only; not end-to-end filter accuracy.",
            "Synthetic queries with held-out templates; v2 also separates source styles. Not a blind real-user study.",
            "Unsupported examples cover a small explicit list; arbitrary unseen requests are not validated.",
            "Runtime validation and end-to-end evaluation are separate from these token-role metrics.",
        ],
    }


def parse_args():
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=int, default=32)
    parser.add_argument("--dataset-dir", type=Path, default=ROOT / "data/training")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "models/tiny-filter")
    parser.add_argument("--version", default="0.6.1")
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("epochs must be positive")
    return args


def seed_everything():
    random.seed(SEED)
    np.random.seed(SEED)
    torch.manual_seed(SEED)
    torch.set_num_threads(2)
    torch.use_deterministic_algorithms(True)


def main():
    args = parse_args()
    seed_everything()

    # Step 1: Load the generated dataset, its contract and integrity metadata.
    data_path = args.dataset_dir / "generated"
    contract = json.loads((data_path / "contract.json").read_text())
    dataset_manifest = json.loads((args.dataset_dir / "manifest.json").read_text())
    raw = load_splits(data_path, dataset_manifest)
    check_split_integrity(raw, dataset_manifest)

    # Step 2: Encode all splits using the same token vocabulary and label contract.
    label_count = len(contract["labels"])
    datasets = {split: encode(rows, contract) for split, rows in raw.items()}

    # Step 4: Initialize a CPU model: 24-wide embeddings, two 32-channel convolutions,
    # then a per-token classifier (21 labels in the current contract); see model.py.
    model = TokenClassifier(len(contract["vocabulary"]), label_count)

    # Steps 3–6: Train in batches for 32 epochs by default and select by validation macro F1.
    best_state, best_epoch, history = train(model, datasets, label_count, args.epochs)

    # Step 6: Restore the best epoch's weights before saving, exporting and testing.
    model.load_state_dict(best_state)
    model.eval()

    checkpoints = ROOT / "training/checkpoints"
    checkpoints.mkdir(exist_ok=True)
    torch.save(model.state_dict(), checkpoints / "tiny-filter.pt")

    exported = export_model(model, contract, args.output_dir, raw["validation"][:3], args.version)

    report = build_report(args, best_epoch, history, exported, dataset_manifest, model, datasets, label_count)
    (args.output_dir / "training-report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({key: report[key] for key in ("selectedEpoch", "parameters", "weightsBytes", "test")}, indent=2))

if __name__ == "__main__":
    main()
