import { readWeights, validateManifest } from "../../model-shared/src/index.ts";
import { WebGpuContext, availableGpu } from "./webgpu-context.ts";
import { ModelProgram } from "./model-program.ts";
import { ModelRuntime } from "./model-runtime.ts";
import { shader } from "./shader.ts";
import { WebGpuError } from "./errors.ts";

import type { ModelManifest } from "../../model-shared/src/index.ts";
import type { WebGpuModel } from "./types.ts";

export { WebGpuError, availableGpu };
export type { WebGpuModel } from "./types.ts";

/** Validate the export, connect to the GPU, prepare the network and return a runtime. */
export async function createWebGpuModel(
  manifest: ModelManifest,
  bytes: Uint8Array,
  gpu: GPU | undefined = availableGpu(),
): Promise<WebGpuModel> {

  if (!gpu) {
    throw new WebGpuError(
      "backend-unavailable",
      "WebGPU is not exposed in this environment. Please use the CPU fallback backend.",
    );
  }

  const model = validateManifest(manifest);
  const weights = readWeights(model, bytes);
  const context = await WebGpuContext.create(gpu);

  let program: ModelProgram | undefined;

  try {
    program = await ModelProgram.create({
      context,
      manifest: model,
      weights,
      shader,
    });

    return new ModelRuntime(context, program, model);

  } catch (error) {
    program?.dispose();
    context.dispose();
    throw error;
  }
}
