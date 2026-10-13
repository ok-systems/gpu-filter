import type { ComputeLayer } from "./types.ts";
import type { ModelProgram } from "./model-program.ts";
import type { WebGpuContext } from "./webgpu-context.ts";

interface ComputePass {
  layer: ComputeLayer;
  input: GPUBuffer;
  output: GPUBuffer;
}

/** One query owns its input, intermediate results, commands and readback buffer. */
export class InferenceRun {
  private readonly context: WebGpuContext;
  private readonly program: ModelProgram;
  private readonly ids: readonly number[];
  private readonly buffers: GPUBuffer[] = [];
  private tokenIds!: GPUBuffer;
  private unusedInput!: GPUBuffer;
  private embeddings!: GPUBuffer;
  private hidden1!: GPUBuffer;
  private hidden2!: GPUBuffer;
  private logits!: GPUBuffer;
  private readback!: GPUBuffer;
  private command!: GPUCommandEncoder;

  constructor(context: WebGpuContext, program: ModelProgram, ids: readonly number[]) {
    this.context = context;
    this.program = program;
    this.ids = ids;
  }

  async execute(): Promise<Float32Array> {
    return this.context.withErrorScopes("gpu-inference-failed", async () => {
      try {
        this.allocateBuffers();
        this.uploadTokenIds();
        this.command = this.context.device.createCommandEncoder({ label: "filter inference" });

        this.recordEmbedding();
        this.recordConvolution("conv1");
        this.recordConvolution("conv2");
        this.recordClassifier();

        this.recordOutputCopy();
        this.submit();
        return await this.readLogits();
      } finally {
        this.dispose();
      }
    });
  }

  private allocateBuffers(): void {
    const { layers } = this.program;
    const bytesFor = (width: number) => this.ids.length * width * Float32Array.BYTES_PER_ELEMENT;
    this.tokenIds = this.buffer("tokens", this.ids.length * Uint32Array.BYTES_PER_ELEMENT,
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
    // All pipelines share one binding layout. Embedding does not use its input binding.
    this.unusedInput = this.buffer("unused embedding input", 4, GPUBufferUsage.STORAGE);
    this.embeddings = this.buffer("embeddings", bytesFor(layers.embedding.outputWidth), GPUBufferUsage.STORAGE);
    this.hidden1 = this.buffer("hidden 1", bytesFor(layers.conv1.outputWidth), GPUBufferUsage.STORAGE);
    this.hidden2 = this.buffer("hidden 2", bytesFor(layers.conv2.outputWidth), GPUBufferUsage.STORAGE);
    this.logits = this.buffer("logits", bytesFor(layers.classifier.outputWidth),
      GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC);
    this.readback = this.buffer("logit readback", this.logits.size,
      GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ);
  }

  private uploadTokenIds(): void {
    this.context.device.queue.writeBuffer(this.tokenIds, 0, new Uint32Array(this.ids));
  }

  private recordEmbedding(): void {
    this.recordComputePass({ layer: this.program.layers.embedding, input: this.unusedInput, output: this.embeddings });
  }

  private recordConvolution(name: "conv1" | "conv2"): void {
    this.recordComputePass({
      layer: this.program.layers[name],
      input: name === "conv1" ? this.embeddings : this.hidden1,
      output: name === "conv1" ? this.hidden1 : this.hidden2,
    });
  }

  private recordClassifier(): void {
    this.recordComputePass({ layer: this.program.layers.classifier, input: this.hidden2, output: this.logits });
  }

  /** Bind the layer's resources, then dispatch one GPU invocation per output value. */
  private recordComputePass({ layer, input, output }: ComputePass): void {
    const parameters = this.createLayerParameters(layer);
    const resources = [this.program.weights, this.tokenIds, input, output, parameters];
    const bindings = this.context.device.createBindGroup({
      layout: this.program.bindingLayout,
      entries: resources.map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
    const pass = this.command.beginComputePass({ label: layer.name });
    pass.setPipeline(layer.pipeline);
    pass.setBindGroup(0, bindings);
    // shader.ts uses @workgroup_size(64); extra invocations exit at its bounds check.
    pass.dispatchWorkgroups(Math.ceil(this.ids.length * layer.outputWidth / 64));
    pass.end();
  }

  private createLayerParameters(layer: ComputeLayer): GPUBuffer {
    const values = new Uint32Array([
      this.ids.length, layer.inputWidth, layer.outputWidth,
      layer.weightOffset, layer.biasOffset,
      0, 0, 0, // Keep the uniform allocation padded to 32 bytes.
    ]);
    const parameters = this.buffer(`${layer.name} parameters`, values.byteLength,
      GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    this.context.device.queue.writeBuffer(parameters, 0, values);
    return parameters;
  }

  private recordOutputCopy(): void {
    this.command.copyBufferToBuffer(this.logits, 0, this.readback, 0, this.readback.size);
  }

  private submit(): void {
    this.context.device.queue.submit([this.command.finish()]);
  }

  private async readLogits(): Promise<Float32Array> {
    await this.readback.mapAsync(GPUMapMode.READ);
    let scores: Float32Array;
    try {
      // Copy before unmapping: the mapped memory belongs to the GPU buffer.
      scores = new Float32Array(this.readback.getMappedRange().slice(0));
    } finally {
      this.readback.unmap();
    }
    this.context.assertUsable();
    if (scores.some(value => !Number.isFinite(value))) {
      throw new Error("GPU returned non-finite logits.");
    }
    return scores;
  }

  private buffer(label: string, size: number, usage: GPUBufferUsageFlags): GPUBuffer {
    const buffer = this.context.device.createBuffer({ label, size, usage });
    this.buffers.push(buffer);
    return buffer;
  }

  private dispose(): void {
    for (const buffer of this.buffers) buffer.destroy();
    this.buffers.length = 0;
  }
}
