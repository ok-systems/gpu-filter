import type { ModelManifest } from "../../model-shared/src/index.ts";
import { WebGpuError } from "./errors.ts";
import type { ComputeLayer, ComputePipelines, ModelLayers } from "./types.ts";
import type { WebGpuContext } from "./webgpu-context.ts";

interface ProgramOptions {
  context: WebGpuContext;
  manifest: ModelManifest;
  weights: Float32Array;
  shader: string;
}

/** Persistent GPU resources shared by every query: weights, layout and pipelines. */
export class ModelProgram {
  readonly weights: GPUBuffer;
  readonly bindingLayout: GPUBindGroupLayout;
  readonly layers: ModelLayers;

  static async create(options: ProgramOptions): Promise<ModelProgram> {
    const { context, manifest, weights, shader } = options;
    let uploadedWeights: GPUBuffer | undefined;

    try {
      return await context.withErrorScopes("gpu-initialization-failed", async () => {
        const device = context.device;
        uploadedWeights = uploadWeights(device, weights);
        const module = await compileShader(device, shader);
        const bindingLayout = createBindingLayout(device);
        const pipelines = await createPipelines(device, module, bindingLayout);
        const layers = describeLayers(manifest, pipelines);
        return new ModelProgram(uploadedWeights, bindingLayout, layers);
      });
    } catch (error) {
      uploadedWeights?.destroy();
      throw error;
    }
  }

  private constructor(weights: GPUBuffer, layout: GPUBindGroupLayout, layers: ModelLayers) {
    this.weights = weights;
    this.bindingLayout = layout;
    this.layers = layers;
  }

  dispose(): void { this.weights.destroy(); }
}

function uploadWeights(device: GPUDevice, values: Float32Array): GPUBuffer {
  const buffer = device.createBuffer({
    label: "trained weights", size: values.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  });
  try {
    device.queue.writeBuffer(buffer, 0, values as Float32Array<ArrayBuffer>);
    return buffer;
  } catch (error) {
    buffer.destroy();
    throw error;
  }
}

async function compileShader(device: GPUDevice, shader: string): Promise<GPUShaderModule> {
  const module = device.createShaderModule({ label: "filter forward pass", code: shader });
  const compilation = await module.getCompilationInfo();
  const errors = compilation.messages.filter(message => message.type === "error");
  if (errors.length) {
    throw new WebGpuError("gpu-initialization-failed", errors.map(error => `${error.lineNum}:${error.linePos} ${error.message}`).join("; "));
  }
  return module;
}

function createBindingLayout(device: GPUDevice): GPUBindGroupLayout {
  // Binding numbers match the declarations at the top of shader.ts.
  return device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } }, // weights
    { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } }, // token IDs
    { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } }, // input
    { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } }, // output
    { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } }, // layer parameters
  ] });
}

async function createPipelines(
  device: GPUDevice, module: GPUShaderModule, bindings: GPUBindGroupLayout,
): Promise<ComputePipelines> {
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bindings] });
  const create = (entryPoint: string) => device.createComputePipelineAsync({
    label: entryPoint, layout, compute: { module, entryPoint },
  });
  const [embedding, convolution, classifier] = await Promise.all([
    create("embedding"), create("convolution"), create("classifier"),
  ]);
  return { embedding, convolution, classifier };
}

function describeLayers(manifest: ModelManifest, pipelines: ComputePipelines): ModelLayers {
  // WGSL indexes floats, while the export records tensor offsets in bytes.
  const offsets = new Map(manifest.tensors.map(tensor => [tensor.name, tensor.byteOffset / 4]));
  const layer = (name: string, pipeline: GPUComputePipeline, inputWidth: number, outputWidth: number): ComputeLayer => ({
    name, pipeline, inputWidth, outputWidth,
    weightOffset: offsets.get(`${name}.weight`)!,
    biasOffset: offsets.get(`${name}.bias`) ?? 0,
  });
  const { embeddingWidth, hiddenWidth } = manifest.architecture;
  return {
    embedding: layer("embedding", pipelines.embedding, 0, embeddingWidth),
    conv1: layer("conv1", pipelines.convolution, embeddingWidth, hiddenWidth),
    conv2: layer("conv2", pipelines.convolution, hiddenWidth, hiddenWidth),
    classifier: layer("classifier", pipelines.classifier, hiddenWidth, manifest.contract.labels.length),
  };
}
