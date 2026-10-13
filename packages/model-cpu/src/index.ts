import {
  createEncoder,
  predictionsFromLogits,
  readWeights,
  validateManifest,
  validateTokenIds,
} from "../../model-shared/src/index.ts";
import type { ModelManifest, Prediction } from "../../model-shared/src/index.ts";
export { validateManifest, vocabularyKey } from "../../model-shared/src/index.ts";
export type { ModelManifest, Prediction } from "../../model-shared/src/index.ts";

export interface CpuModel {
  manifest: ModelManifest;

  /** Run the learned layers and return a score for each token and label. */
  forward(ids: readonly number[]): Float32Array;

  /** Tokenize a query and turn model scores into labeled token predictions. */
  predict(query: string): Prediction[];
}

/** Create a CPU inference runtime from the exported weights and contract. */
export function createCpuModel(manifest: ModelManifest, bytes: Uint8Array): CpuModel {
  const m = validateManifest(manifest);
  const allWeights = readWeights(m, bytes);
  const tensors = new Map(
    m.tensors.map(
      (t) =>
        [t.name, allWeights.subarray(t.byteOffset / 4, (t.byteOffset + t.byteLength) / 4)] as const,
    ),
  );

  /** Look up one tensor in the decoded model weights. */
  const weights = (name: string) => tensors.get(name)!;
  const encode = createEncoder(m);
  const labels = m.contract.labels;

  /** Apply a width-three convolution and ReLU to each token. */
  function conv(input: Float32Array, length: number, inWidth: number, name: string): Float32Array {
    const output = new Float32Array(length * 32);
    const w = weights(`${name}.weight`),
      b = weights(`${name}.bias`);
    for (let position = 0; position < length; position++) {
      for (let out = 0; out < 32; out++) {
        let sum = b[out]!;
        for (let channel = 0; channel < inWidth; channel++) {
          for (let k = 0; k < 3; k++) {
            const neighbor = position + k - 1;
            if (neighbor >= 0 && neighbor < length) {
              sum += input[neighbor * inWidth + channel]! * w[(out * inWidth + channel) * 3 + k]!;
            }
          }
        }
        output[position * 32 + out] = Math.max(0, sum);
      }
    }
    return output;
  }

  /** Run the learned layers and return a score for each token and label. */
  function forward(ids: readonly number[]): Float32Array {
    validateTokenIds(ids, m);
    const embedded = new Float32Array(ids.length * 24);
    const embeddings = weights("embedding.weight");
    ids.forEach((id, position) =>
      embedded.set(embeddings.subarray(id * 24, (id + 1) * 24), position * 24),
    );
    // No batch padding is materialized: zero neighbors are applied separately at each layer.
    const hidden = conv(conv(embedded, ids.length, 24, "conv1"), ids.length, 32, "conv2");
    const output = new Float32Array(ids.length * labels.length);
    const w = weights("classifier.weight"),
      b = weights("classifier.bias");
    for (let position = 0; position < ids.length; position++) {
      for (let label = 0; label < labels.length; label++) {
        let sum = b[label]!;
        for (let channel = 0; channel < 32; channel++) {
          sum += hidden[position * 32 + channel]! * w[label * 32 + channel]!;
        }
        output[position * labels.length + label] = sum;
      }
    }
    return output;
  }

  /** Tokenize a query and turn model scores into labeled token predictions. */
  function predict(query: string): Prediction[] {
    const { tokens, ids } = encode(query);
    return predictionsFromLogits(tokens, ids, forward(ids), m);
  }

  return { manifest: m, forward, predict };
}
