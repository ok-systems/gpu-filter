import type { ModelManifest } from "./types.ts";

/** Validate each part of the export before any runtime allocates model resources. */
export function validateManifest(value: unknown): ModelManifest {
  if (!value || typeof value !== "object") {
    throw new Error("Invalid model manifest");
  }
  const manifest = value as ModelManifest;

  validateMetadata(manifest);
  validateArchitecture(manifest.architecture);
  validateTokenContract(manifest.contract);
  validateLabels(manifest.contract);

  const expectedShapes = expectedTensorShapes(manifest);
  const totalWeightBytes = validateTensorLayout(manifest.tensors, expectedShapes);
  validateModelSize(manifest, totalWeightBytes);

  return manifest;
}

function validateMetadata(manifest: ModelManifest): void {
  if (
    manifest.formatVersion !== 1 ||
    manifest.dtype !== "float32" ||
    manifest.byteOrder !== "little-endian" ||
    typeof manifest.id !== "string" ||
    typeof manifest.version !== "string" ||
    !/^[a-f0-9]{64}$/.test(manifest.weightsSha256)
  ) {
    throw new Error("Unsupported model contract");
  }
}

function validateArchitecture(architecture: ModelManifest["architecture"]): void {
  if (
    !architecture ||
    architecture.type !== "embedding-conv1d-relu-conv1d-relu-linear" ||
    architecture.embeddingWidth !== 24 ||
    architecture.hiddenWidth !== 32 ||
    architecture.kernelSize !== 3 ||
    architecture.padding !== 1 ||
    architecture.paddingMaskAfterEachConv !== true ||
    architecture.convConvention !== "cross-correlation"
  ) {
    throw new Error("Unsupported model contract");
  }
}

function validateTokenContract(contract: ModelManifest["contract"]): void {
  if (
    !contract ||
    ![1, 2].includes(contract.version) ||
    contract.tokenizer !== "gpu-filter-tokenizer-v1" ||
    contract.offsets !== "utf16" ||
    contract.numericToken !== "<number>" ||
    contract.paddingId !== 0 ||
    contract.unknownId !== 1
  ) {
    throw new Error("Unsupported model contract");
  }

  const vocabulary = contract.vocabulary;
  if (
    !Array.isArray(vocabulary) ||
    vocabulary.length < 3 ||
    vocabulary.some(entry => typeof entry !== "string") ||
    new Set(vocabulary).size !== vocabulary.length ||
    vocabulary[0] !== "<pad>" ||
    vocabulary[1] !== "<unk>" ||
    vocabulary[2] !== "<number>"
  ) {
    throw new Error("Unsupported model contract");
  }
}

function validateLabels(contract: ModelManifest["contract"]): void {
  const roles = [
    "category", "gender", "color", "size", "feature", "price",
    "availability", "unsupported",
  ];
  if (contract.version === 2) roles.push("gift", "material");

  // BIO labels describe the beginning and continuation of each recognized phrase.
  const expectedLabels = ["O", ...roles.flatMap(role => [`B-${role}`, `I-${role}`])];
  if (JSON.stringify(contract.labels) !== JSON.stringify(expectedLabels)) {
    throw new Error("Unsupported model labels");
  }
}

function expectedTensorShapes(manifest: ModelManifest): Record<string, number[]> {
  const { embeddingWidth, hiddenWidth, kernelSize } = manifest.architecture;
  const vocabularySize = manifest.contract.vocabulary.length;
  const labelCount = manifest.contract.labels.length;

  return {
    "embedding.weight": [vocabularySize, embeddingWidth],
    "conv1.weight": [hiddenWidth, embeddingWidth, kernelSize],
    "conv1.bias": [hiddenWidth],
    "conv2.weight": [hiddenWidth, hiddenWidth, kernelSize],
    "conv2.bias": [hiddenWidth],
    "classifier.weight": [labelCount, hiddenWidth],
    "classifier.bias": [labelCount],
  };
}

/** Tensors must occur exactly once and occupy consecutive ranges of the weight file. */
function validateTensorLayout(
  tensors: ModelManifest["tensors"],
  expectedShapes: Record<string, number[]>,
): number {
  if (!Array.isArray(tensors) || tensors.length !== Object.keys(expectedShapes).length) {
    throw new Error("Invalid model tensors");
  }

  let nextByteOffset = 0;
  const seenTensorNames = new Set<string>();
  for (const tensor of tensors) {
    if (
      !tensor ||
      seenTensorNames.has(tensor.name) ||
      !expectedShapes[tensor.name] ||
      JSON.stringify(tensor.shape) !== JSON.stringify(expectedShapes[tensor.name]) ||
      tensor.byteOffset !== nextByteOffset
    ) {
      throw new Error("Invalid tensor layout");
    }

    const parameterCount = tensor.shape.reduce((count, dimensionSize) => count * dimensionSize, 1);
    const expectedByteLength = parameterCount * Float32Array.BYTES_PER_ELEMENT;
    if (tensor.byteLength !== expectedByteLength) {
      throw new Error("Invalid tensor layout");
    }
    nextByteOffset += tensor.byteLength;
    seenTensorNames.add(tensor.name);
  }
  return nextByteOffset;
}

function validateModelSize(manifest: ModelManifest, totalWeightBytes: number): void {
  const expectedParameterCount = totalWeightBytes / Float32Array.BYTES_PER_ELEMENT;
  if (manifest.weightsBytes !== totalWeightBytes || manifest.parameters !== expectedParameterCount) {
    throw new Error("Invalid model size");
  }
}
