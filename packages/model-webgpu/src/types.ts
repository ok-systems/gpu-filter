import type { ModelManifest, Prediction } from "../../model-shared/src/index.ts";

export interface AdapterInfo {
  vendor: string;
  architecture: string;
  device: string;
  description: string;
  isFallbackAdapter: boolean;
}

export interface WebGpuModel {
  manifest: ModelManifest;
  readonly usable: boolean;
  readonly adapterInfo: AdapterInfo;
  /** Snapshot and queue inputs so concurrent requests cannot interfere. */
  forward(ids: readonly number[]): Promise<Float32Array>;
  /** Encode the query, run the network and interpret its token scores. */
  predict(query: string): Promise<Prediction[]>;
  /** Release persistent resources; queued requests will reject. */
  dispose(): void;
}

export interface ComputeLayer {
  name: string;
  pipeline: GPUComputePipeline;
  inputWidth: number;
  outputWidth: number;
  weightOffset: number;
  biasOffset: number;
}

export interface ComputePipelines {
  embedding: GPUComputePipeline;
  convolution: GPUComputePipeline;
  classifier: GPUComputePipeline;
}

export type ModelLayers = Record<"embedding" | "conv1" | "conv2" | "classifier", ComputeLayer>;
