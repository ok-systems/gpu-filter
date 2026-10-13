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

