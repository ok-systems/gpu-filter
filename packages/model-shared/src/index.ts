import { tokenize } from "../../tokenizer/src/index.ts";
import type { Token } from "../../tokenizer/src/index.ts";

export interface ModelManifest {
  formatVersion: number;
  id: string;
  version: string;
  parameters: number;
  weightsBytes: number;
  weightsSha256: string;
  dtype: string;
  byteOrder: string;
  architecture: {
    type: string;
    embeddingWidth: number;
    hiddenWidth: number;
    kernelSize: number;
    padding: number;
    paddingMaskAfterEachConv: boolean;
    convConvention: string;
    tensorLayout: string;
  };
  contract: {
    version: number;
    tokenizer: string;
    offsets: string;
    numericToken: string;
    paddingId: number;
    unknownId: number;
    vocabulary: string[];
    labels: string[];
  };
  tensors: {
    name: string;
    shape: number[];
    byteOffset: number;
    byteLength: number;
  }[];
}
export interface Prediction extends Token {
  tokenId: number;
  label: string;
  confidence: number;
}

/** Map numeric tokens to the shared number entry in the vocabulary. */
export function vocabularyKey(value: string): string {
  return /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(value) ? "<number>" : value;
}

/** Check the model architecture, vocabulary and tensor layout before inference. */
export function validateManifest(value: unknown): ModelManifest {
  if (!value || typeof value !== "object") {
    throw new Error("Invalid model manifest");
  }
  const m = value as ModelManifest;
  const a = m.architecture,
    c = m.contract;
  if (
    m.formatVersion !== 1 ||
    m.dtype !== "float32" ||
    m.byteOrder !== "little-endian" ||
    typeof m.id !== "string" ||
    typeof m.version !== "string" ||
    !/^[a-f0-9]{64}$/.test(m.weightsSha256) ||
    !a ||
    a.type !== "embedding-conv1d-relu-conv1d-relu-linear" ||
    a.embeddingWidth !== 24 ||
    a.hiddenWidth !== 32 ||
    a.kernelSize !== 3 ||
    a.padding !== 1 ||
    a.paddingMaskAfterEachConv !== true ||
    a.convConvention !== "cross-correlation" ||
    !c ||
    ![1, 2].includes(c.version) ||
    c.tokenizer !== "gpu-filter-tokenizer-v1" ||
    c.offsets !== "utf16" ||
    c.numericToken !== "<number>" ||
    c.paddingId !== 0 ||
    c.unknownId !== 1 ||
    !Array.isArray(c.vocabulary) ||
    c.vocabulary.length < 3 ||
    c.vocabulary.some((v) => typeof v !== "string") ||
    new Set(c.vocabulary).size !== c.vocabulary.length ||
    c.vocabulary[0] !== "<pad>" ||
    c.vocabulary[1] !== "<unk>" ||
    c.vocabulary[2] !== "<number>"
  ) {
    throw new Error("Unsupported model contract");
  }
  const roles = [
    "category",
    "gender",
    "color",
    "size",
    "feature",
    "price",
    "availability",
    "unsupported",
  ];
  if (c.version === 2) {
    roles.push("gift", "material");
  }
  const expectedLabels = ["O", ...roles.flatMap((r) => [`B-${r}`, `I-${r}`])];
  if (JSON.stringify(c.labels) !== JSON.stringify(expectedLabels)) {
    throw new Error("Unsupported model labels");
  }
  const shapes: Record<string, number[]> = {
    "embedding.weight": [c.vocabulary.length, 24],
    "conv1.weight": [32, 24, 3],
    "conv1.bias": [32],
    "conv2.weight": [32, 32, 3],
    "conv2.bias": [32],
    "classifier.weight": [c.labels.length, 32],
    "classifier.bias": [c.labels.length],
  };
  if (
    !Array.isArray(m.tensors) ||
    m.tensors.length !== Object.keys(shapes).length
  ) {
    throw new Error("Invalid model tensors");
  }
  let offset = 0;
  const seen = new Set<string>();
  for (const t of m.tensors) {
    if (
      !t ||
      seen.has(t.name) ||
      !shapes[t.name] ||
      JSON.stringify(t.shape) !== JSON.stringify(shapes[t.name]) ||
      t.byteOffset !== offset ||
      t.byteLength !== t.shape.reduce((n, s) => n * s, 1) * 4
    ) {
      throw new Error("Invalid tensor layout");
    }
    offset += t.byteLength;
    seen.add(t.name);
  }
  if (m.weightsBytes !== offset || m.parameters !== offset / 4) {
    throw new Error("Invalid model size");
  }
  return m;
}

/** Decode the exported float32 weights and reject invalid values. */
export function readWeights(
  manifest: ModelManifest,
  bytes: Uint8Array,
): Float32Array {
  validateManifest(manifest);
  if (bytes.byteLength !== manifest.weightsBytes) {
    throw new Error("Model weight size mismatch");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const values = new Float32Array(bytes.byteLength / 4);
  for (let i = 0; i < values.length; i++) {
    values[i] = view.getFloat32(i * 4, true);
    if (!Number.isFinite(values[i])) {
      throw new Error("Non-finite model weight");
    }
  }
  return values;
}

/** Reject token IDs or sequence lengths that the model cannot process. */
export function validateTokenIds(
  ids: readonly number[],
  manifest: ModelManifest,
): void {
  if (ids.length > 128) {
    throw new RangeError("Model supports at most 128 tokens");
  }
  if (
    ids.some(
      (id) =>
        !Number.isInteger(id) ||
        id < 1 ||
        id >= manifest.contract.vocabulary.length,
    )
  ) {
    throw new RangeError("Invalid real-token ID");
  }
}

/** Create a query encoder using the exported model vocabulary. */
export function createEncoder(manifest: ModelManifest) {
  const vocabulary = new Map(
    manifest.contract.vocabulary.map((v, i) => [v, i]),
  );
  return (query: string) => {
    const tokens = tokenize(query);
    const ids = tokens.map(
      (t) =>
        vocabulary.get(vocabularyKey(t.normalized)) ??
        manifest.contract.unknownId,
    );
    validateTokenIds(ids, manifest);
    return { tokens, ids };
  };
}

/** Choose each token label and compute its confidence from the model scores. */
export function predictionsFromLogits(
  tokens: readonly Token[],
  ids: readonly number[],
  logits: Float32Array,
  manifest: ModelManifest,
): Prediction[] {
  const labels = manifest.contract.labels;
  if (
    ids.length !== tokens.length ||
    logits.length !== tokens.length * labels.length ||
    logits.some((v) => !Number.isFinite(v))
  ) {
    throw new Error("Invalid model logits");
  }
  return tokens.map((t, position) => {
    const row = logits.subarray(
      position * labels.length,
      (position + 1) * labels.length,
    );
    let best = 0;
    for (let i = 1; i < row.length; i++) {
      if (row[i]! > row[best]!) {
        best = i;
      }
    }
    const denominator = row.reduce(
      (sum, v) => sum + Math.exp(v - row[best]!),
      0,
    );
    return {
      ...t,
      tokenId: ids[position]!,
      label: labels[best]!,
      confidence: 1 / denominator,
    };
  });
}
