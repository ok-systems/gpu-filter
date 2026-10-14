import { createCpuModel } from "../../model-cpu/src/index.ts";
import type { CpuModel } from "../../model-cpu/src/index.ts";
import { availableGpu, createWebGpuModel, WebGpuError } from "../../model-webgpu/src/index.ts";
import type { WebGpuModel } from "../../model-webgpu/src/index.ts";
import { loadModelAssets } from "./model-assets.ts";

// Preserve existing internal imports used by validation tools.
export { loadModelAssets } from "./model-assets.ts";

interface LoadedModel<Model> {
  model: Model;
  downloadBytes: number;
}

export type LoadedModelRuntime = LoadedModel<CpuModel | WebGpuModel>;

let cpuRuntimePromise: Promise<LoadedModel<CpuModel>> | undefined;
let gpuRuntimePromise: Promise<LoadedModel<WebGpuModel>> | undefined;
let activeGpuRuntime: WebGpuModel | undefined;

/** CPU weights are initialized once; a failed initialization can be retried. */
export function loadCpuModel(): Promise<LoadedModel<CpuModel>> {
  if (!cpuRuntimePromise) {
    cpuRuntimePromise = loadModelAssets().then(({ manifest, bytes, downloadBytes }) => ({
      model: createCpuModel(manifest, bytes), downloadBytes,
    })).catch(error => {
      cpuRuntimePromise = undefined;
      throw error;
    });
  }
  return cpuRuntimePromise;
}

/** Reuse a healthy GPU instance or release and replace a lost/disposed one. */
export function loadWebGpuModel(): Promise<LoadedModel<WebGpuModel>> {

  if (!availableGpu()) {
    return Promise.reject(new WebGpuError(
      "backend-unavailable",
      "WebGPU is not exposed in this environment. Use a supporting browser on HTTPS or localhost.",
    ));
  }

  if (activeGpuRuntime && !activeGpuRuntime.usable) {
    activeGpuRuntime.dispose();
    activeGpuRuntime = undefined;
    gpuRuntimePromise = undefined;
  }

  if (!gpuRuntimePromise) {
    gpuRuntimePromise = loadModelAssets().then(async ({ manifest, bytes, downloadBytes }) => {
      // Time to put it all together
      const model = await createWebGpuModel(manifest, bytes);
      activeGpuRuntime = model;
      return { model, downloadBytes };
    }).catch(error => {
      gpuRuntimePromise = undefined;
      throw error;
    });
  }
  return gpuRuntimePromise;
}
