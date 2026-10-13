import { validateManifest } from "./manifest.ts";
import type { ModelManifest } from "./types.ts";

/** Decode the export's little-endian float32 values, regardless of host byte order. */
export function readWeights(manifest: ModelManifest, bytes: Uint8Array): Float32Array {
  validateManifest(manifest);
  if (bytes.byteLength !== manifest.weightsBytes) {
    throw new Error("Model weight size mismatch");
  }

  const byteView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const bytesPerWeight = Float32Array.BYTES_PER_ELEMENT;
  const weights = new Float32Array(bytes.byteLength / bytesPerWeight);
  for (let weightIndex = 0; weightIndex < weights.length; weightIndex++) {
    const byteOffset = weightIndex * bytesPerWeight;
    const weight = byteView.getFloat32(byteOffset, true);
    if (!Number.isFinite(weight)) throw new Error("Non-finite model weight");
    weights[weightIndex] = weight;
  }
  return weights;
}
