import {
  createEncoder,
  predictionsFromLogits,
  readWeights,
  validateManifest,
  validateTokenIds,
} from "../../model-shared/src/index.ts";

import type { ModelManifest, Prediction } from "../../model-shared/src/index.ts";
import { shader } from "./shader.ts";

export class WebGpuError extends Error {
  readonly code: string;

  /** Create a GPU error with a stable code for API diagnostics. */
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "WebGpuError";
  }
}

export interface WebGpuModel {
  manifest: ModelManifest;
  readonly usable: boolean;
  readonly adapterInfo: {
    vendor: string;
    architecture: string;
    device: string;
    description: string;
    isFallbackAdapter: boolean;
  };

  /** Copy and queue token IDs so concurrent requests cannot interfere. */
  forward(ids: readonly number[]): Promise<Float32Array>;

  /** Encode a query, run GPU inference and return labeled tokens. */
  predict(query: string): Promise<Prediction[]>;

  /** Release GPU resources and mark this runtime as unusable. */
  dispose(): void;
}

/** Return the browser GPU API when it is available. */
export function availableGpu(): GPU | undefined {
  return typeof navigator === "undefined" ? undefined : navigator.gpu;
}

/** Load weights and compute pipelines into a hardware GPU runtime. */
export async function createWebGpuModel(
  manifest: ModelManifest,
  bytes: Uint8Array,
  gpu: GPU | undefined = availableGpu(),
): Promise<WebGpuModel> {
  if (!gpu) {
    throw new WebGpuError(
      "backend-unavailable",
      "WebGPU is not exposed in this environment. Use a supporting browser on HTTPS or localhost.",
    );
  }

  const m = validateManifest(manifest);
  const values = readWeights(m, bytes);
  const adapter = await gpu.requestAdapter({ powerPreference: "low-power" });

  if (!adapter) {
    throw new WebGpuError("backend-unavailable", "No WebGPU adapter is available.");
  }

  if (adapter.info?.isFallbackAdapter) {
    throw new WebGpuError(
      "backend-unavailable",
      "Only a software fallback adapter is available; hardware GPU inference was not started.",
    );
  }

  const device = await adapter.requestDevice({ label: "gpu-filter model" });
  let usable = true;
  let lossMessage = "WebGPU device is no longer usable.";

  void device.lost.then((info) => {
    usable = false;
    lossMessage = `WebGPU device lost: ${info.message || info.reason}`;
  });

  device.addEventListener("uncapturederror", () => {
    usable = false;
    lossMessage = "An uncaptured WebGPU error invalidated the model runtime.";
  });

  let weights: GPUBuffer | undefined;
  const offsets = new Map(m.tensors.map((t) => [t.name, t.byteOffset / 4]));
  const encode = createEncoder(m);
  const info = adapter.info;

  try {
    device.pushErrorScope("out-of-memory");
    device.pushErrorScope("validation");
    let pipelines: GPUComputePipeline[];
    let layout: GPUBindGroupLayout;

    try {
      weights = device.createBuffer({
        label: "trained weights",
        size: values.byteLength,
        usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      });
      device.queue.writeBuffer(weights, 0, values as Float32Array<ArrayBuffer>);
      const module = device.createShaderModule({ label: "filter forward pass", code: shader });
      const compilation = await module.getCompilationInfo();
      const errors = compilation.messages.filter((message) => message.type === "error");
      if (errors.length) {
        throw new WebGpuError(
          "gpu-initialization-failed",
          errors.map((e) => `${e.lineNum}:${e.linePos} ${e.message}`).join("; "),
        );
      }
      layout = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
          { binding: 1, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
          { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: "read-only-storage" } },
          { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: "storage" } },
          { binding: 4, visibility: GPUShaderStage.COMPUTE, buffer: { type: "uniform" } },
        ],
      });
      const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
      pipelines = await Promise.all(
        ["embedding", "convolution", "classifier"].map((entryPoint) =>
          device.createComputePipelineAsync({
            label: entryPoint,
            layout: pipelineLayout,
            compute: { module, entryPoint },
          }),
        ),
      );
    } finally {
      const validation = await device.popErrorScope();
      const memory = await device.popErrorScope();
      if (validation || memory) {
        throw new WebGpuError("gpu-initialization-failed", (validation ?? memory)!.message);
      }
    }

    if (!usable) {
      throw new WebGpuError("gpu-device-lost", lossMessage);
    }

    const trainedWeights = weights!;
    let tail = Promise.resolve();

    /** Run one inference request and clean up its temporary GPU buffers. */
    async function execute(ids: readonly number[]): Promise<Float32Array> {

      if (!usable) {
        throw new WebGpuError("gpu-device-lost", lossMessage);
      }
      validateTokenIds(ids, m);
      if (!ids.length) {
        return new Float32Array();
      }
      const temporary: GPUBuffer[] = [];

      /** Create a GPU buffer and track it for cleanup after this request. */
      const buffer = (label: string, size: number, usage: GPUBufferUsageFlags) => {
        const b = device.createBuffer({ label, size, usage });
        temporary.push(b);
        return b;
      };

      device.pushErrorScope("out-of-memory");
      device.pushErrorScope("validation");

      let result: Float32Array | undefined;
      let failure: unknown;

      try {
        const tokenIds = buffer(
          "tokens",
          ids.length * 4,
          GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
        );
        device.queue.writeBuffer(tokenIds, 0, new Uint32Array(ids));

        const dummy = buffer("unused embedding input", 4, GPUBufferUsage.STORAGE);
        const embedded = buffer("embeddings", ids.length * 24 * 4, GPUBufferUsage.STORAGE);
        const hidden1 = buffer("hidden 1", ids.length * 32 * 4, GPUBufferUsage.STORAGE);
        const hidden2 = buffer("hidden 2", ids.length * 32 * 4, GPUBufferUsage.STORAGE);

        const logits = buffer(
          "logits",
          ids.length * m.contract.labels.length * 4,
          GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        );

        const readback = buffer(
          "logit readback",
          ids.length * m.contract.labels.length * 4,
          GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
        );

        const command = device.createCommandEncoder({ label: "filter inference" });

        /** Encode the bindings and compute dispatch for one model layer. */
        function stage(
          pipeline: GPUComputePipeline,
          input: GPUBuffer,
          output: GPUBuffer,
          inWidth: number,
          outWidth: number,
          name: string,
        ) {
          const params = buffer(
            `${name} parameters`,
            32,
            GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
          );
          const config = new Uint32Array([
            ids.length,
            inWidth,
            outWidth,
            offsets.get(`${name}.weight`)!,
            offsets.get(`${name}.bias`) ?? 0,
            0,
            0,
            0,
          ]);
          device.queue.writeBuffer(params, 0, config);
          const bindGroup = device.createBindGroup({
            layout,
            entries: [trainedWeights, tokenIds, input, output, params].map((b, binding) => ({
              binding,
              resource: { buffer: b },
            })),
          });
          const pass = command.beginComputePass({ label: name });
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, bindGroup);
          pass.dispatchWorkgroups(Math.ceil((ids.length * outWidth) / 64));
          pass.end();
        }

        stage(pipelines[0]!, dummy, embedded, 0, 24, "embedding");
        stage(pipelines[1]!, embedded, hidden1, 24, 32, "conv1");
        stage(pipelines[1]!, hidden1, hidden2, 32, 32, "conv2");
        stage(pipelines[2]!, hidden2, logits, 32, m.contract.labels.length, "classifier");

        command.copyBufferToBuffer(logits, 0, readback, 0, readback.size);
        device.queue.submit([command.finish()]);

        await readback.mapAsync(GPUMapMode.READ);

        result = new Float32Array(readback.getMappedRange().slice(0));
        readback.unmap();

        if (!usable) {
          throw new WebGpuError("gpu-device-lost", lossMessage);
        }

        if (result.some((v) => !Number.isFinite(v))) {
          throw new WebGpuError("gpu-inference-failed", "GPU returned non-finite logits.");
        }
      } catch (error) {
        failure = error;
      } finally {
        for (const b of temporary) {
          b.destroy();
        }
      }

      const validation = await device.popErrorScope();
      const memory = await device.popErrorScope();

      if (failure || validation || memory) {
        if (!usable) {
          throw new WebGpuError("gpu-device-lost", lossMessage);
        }
        throw new WebGpuError(
          "gpu-inference-failed",
          failure instanceof Error
            ? failure.message
            : ((validation ?? memory)?.message ?? "GPU inference failed."),
        );
      }
      return result!;
    }

    /** Copy and queue token IDs so concurrent requests cannot interfere. */
    function forward(ids: readonly number[]) {
      // Snapshot inputs so a caller cannot mutate queued work.
      const copied = [...ids];
      const run = tail.then(() => execute(copied));
      tail = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    }

    return {
      manifest: m /** Report whether this GPU runtime can still accept requests. */,
      get usable() {
        return usable;
      },
      adapterInfo: {
        vendor: info?.vendor ?? "",
        architecture: info?.architecture ?? "",
        device: info?.device ?? "",
        description: info?.description ?? "",
        isFallbackAdapter: info?.isFallbackAdapter ?? false,
      },
      forward,

      /** Encode a query, run GPU inference and return labeled tokens. */
      async predict(query) {
        const { tokens, ids } = encode(query);
        return predictionsFromLogits(tokens, ids, await forward(ids), m);
      },

      /** Release GPU resources and mark this runtime as unusable. */
      dispose() {
        usable = false;
        lossMessage = "WebGPU runtime was disposed.";
        trainedWeights.destroy();
        device.destroy();
      },
    };
  } catch (error) {
    usable = false;
    weights?.destroy();
    device.destroy();
    throw error;
  }
}
