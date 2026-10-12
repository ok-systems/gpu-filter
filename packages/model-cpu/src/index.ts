import { tokenize } from "../../tokenizer/src/index.ts";
import type { Token } from "../../tokenizer/src/index.ts";

export interface ModelManifest {
  formatVersion: number; id: string; version: string; parameters: number;
  weightsBytes: number; weightsSha256: string; dtype: string; byteOrder: string;
  architecture: { type: string; embeddingWidth: number; hiddenWidth: number; kernelSize: number; padding: number; paddingMaskAfterEachConv: boolean; convConvention: string; tensorLayout: string };
  contract: { version: number; tokenizer: string; offsets: string; numericToken: string; paddingId: number; unknownId: number; vocabulary: string[]; labels: string[] };
  tensors: { name: string; shape: number[]; byteOffset: number; byteLength: number }[];
}
export interface Prediction extends Token { tokenId: number; label: string; confidence: number }
export interface CpuModel {
  manifest: ModelManifest;
  forward(ids: readonly number[]): Float32Array;
  predict(query: string): Prediction[];
}

/** Keep identical to the numeric-token contract used during training. */
export function vocabularyKey(value: string): string {
  return /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(value) ? "<number>" : value;
}

/** Validate the exact supported architecture before allocating or reading tensors. */
export function validateManifest(value: unknown): ModelManifest {
  if (!value || typeof value !== "object") throw new Error("Invalid model manifest");
  const m = value as ModelManifest;
  const a = m.architecture, c = m.contract;
  if (m.formatVersion !== 1 || m.dtype !== "float32" || m.byteOrder !== "little-endian" ||
      typeof m.id !== "string" || typeof m.version !== "string" || !/^[a-f0-9]{64}$/.test(m.weightsSha256) ||
      !a || a.type !== "embedding-conv1d-relu-conv1d-relu-linear" || a.embeddingWidth !== 24 || a.hiddenWidth !== 32 ||
      a.kernelSize !== 3 || a.padding !== 1 || a.paddingMaskAfterEachConv !== true || a.convConvention !== "cross-correlation" ||
      !c || c.version !== 1 || c.tokenizer !== "gpu-filter-tokenizer-v1" || c.offsets !== "utf16" || c.numericToken !== "<number>" ||
      c.paddingId !== 0 || c.unknownId !== 1 || !Array.isArray(c.vocabulary) || c.vocabulary.length < 3 ||
      c.vocabulary.some(v => typeof v !== "string") || new Set(c.vocabulary).size !== c.vocabulary.length ||
      c.vocabulary[0] !== "<pad>" || c.vocabulary[1] !== "<unk>" || c.vocabulary[2] !== "<number>") throw new Error("Unsupported model contract");
  const roles = ["category", "gender", "color", "size", "feature", "price", "availability", "unsupported"];
  const expectedLabels = ["O", ...roles.flatMap(r => [`B-${r}`, `I-${r}`])];
  if (JSON.stringify(c.labels) !== JSON.stringify(expectedLabels)) throw new Error("Unsupported model labels");
  const shapes: Record<string, number[]> = {
    "embedding.weight": [c.vocabulary.length, 24], "conv1.weight": [32, 24, 3], "conv1.bias": [32],
    "conv2.weight": [32, 32, 3], "conv2.bias": [32], "classifier.weight": [17, 32], "classifier.bias": [17],
  };
  if (!Array.isArray(m.tensors) || m.tensors.length !== Object.keys(shapes).length) throw new Error("Invalid model tensors");
  let offset = 0;
  const seen = new Set<string>();
  for (const t of m.tensors) {
    if (!t || seen.has(t.name) || !shapes[t.name] || JSON.stringify(t.shape) !== JSON.stringify(shapes[t.name]) ||
        t.byteOffset !== offset || t.byteLength !== t.shape.reduce((n, s) => n * s, 1) * 4) throw new Error("Invalid tensor layout");
    offset += t.byteLength; seen.add(t.name);
  }
  if (m.weightsBytes !== offset || m.parameters !== offset / 4) throw new Error("Invalid model size");
  return m;
}

export function createCpuModel(manifest: ModelManifest, bytes: Uint8Array): CpuModel {
  const m = validateManifest(manifest);
  if (bytes.byteLength !== m.weightsBytes) throw new Error("Model weight size mismatch");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tensors = new Map(m.tensors.map(t => {
    const values = new Float32Array(t.byteLength / 4);
    for (let i = 0; i < values.length; i++) {
      values[i] = view.getFloat32(t.byteOffset + i * 4, true);
      if (!Number.isFinite(values[i])) throw new Error("Non-finite model weight");
    }
    return [t.name, values] as const;
  }));
  const weights = (name: string) => tensors.get(name)!;
  const vocabulary = new Map(m.contract.vocabulary.map((v, i) => [v, i]));
  const labels = m.contract.labels;

  function conv(input: Float32Array, length: number, inWidth: number, name: string): Float32Array {
    const output = new Float32Array(length * 32);
    const w = weights(`${name}.weight`), b = weights(`${name}.bias`);
    for (let position = 0; position < length; position++) {
      for (let out = 0; out < 32; out++) {
        let sum = b[out]!;
        for (let channel = 0; channel < inWidth; channel++) {
          for (let k = 0; k < 3; k++) {
            const neighbor = position + k - 1;
            if (neighbor >= 0 && neighbor < length) sum += input[neighbor * inWidth + channel]! * w[(out * inWidth + channel) * 3 + k]!;
          }
        }
        output[position * 32 + out] = Math.max(0, sum);
      }
    }
    return output;
  }
  function forward(ids: readonly number[]): Float32Array {
    if (ids.length > 128) throw new RangeError("Model supports at most 128 tokens");
    if (ids.some(id => !Number.isInteger(id) || id < 1 || id >= m.contract.vocabulary.length)) throw new RangeError("Invalid real-token ID");
    const embedded = new Float32Array(ids.length * 24);
    const embeddings = weights("embedding.weight");
    ids.forEach((id, position) => embedded.set(embeddings.subarray(id * 24, (id + 1) * 24), position * 24));
    // No batch padding is materialized: zero neighbors are applied separately at each layer.
    const hidden = conv(conv(embedded, ids.length, 24, "conv1"), ids.length, 32, "conv2");
    const output = new Float32Array(ids.length * labels.length);
    const w = weights("classifier.weight"), b = weights("classifier.bias");
    for (let position = 0; position < ids.length; position++) {
      for (let label = 0; label < labels.length; label++) {
        let sum = b[label]!;
        for (let channel = 0; channel < 32; channel++) sum += hidden[position * 32 + channel]! * w[label * 32 + channel]!;
        output[position * labels.length + label] = sum;
      }
    }
    return output;
  }
  function predict(query: string): Prediction[] {
    const tokens = tokenize(query);
    const ids = tokens.map(t => vocabulary.get(vocabularyKey(t.normalized)) ?? m.contract.unknownId);
    const logits = forward(ids);
    return tokens.map((t, position) => {
      const row = logits.subarray(position * labels.length, (position + 1) * labels.length);
      let best = 0;
      for (let i = 1; i < row.length; i++) if (row[i]! > row[best]!) best = i;
      const max = row[best]!;
      const denominator = row.reduce((sum, v) => sum + Math.exp(v - max), 0);
      return { ...t, tokenId: ids[position]!, label: labels[best]!, confidence: 1 / denominator };
    });
  }
  return { manifest: m, forward, predict };
}
