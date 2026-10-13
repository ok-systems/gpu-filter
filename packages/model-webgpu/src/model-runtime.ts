import { createEncoder, predictionsFromLogits, validateTokenIds } from "../../model-shared/src/index.ts";
import type { ModelManifest, Prediction } from "../../model-shared/src/index.ts";
import { InferenceRun } from "./inference-run.ts";
import type { ModelProgram } from "./model-program.ts";
import type { WebGpuContext } from "./webgpu-context.ts";
import type { WebGpuModel, AdapterInfo } from "./types.ts";

/** Public model behavior: encode, queue inference, interpret scores and dispose. */
export class ModelRuntime implements WebGpuModel {
  readonly manifest: ModelManifest;
  private readonly context: WebGpuContext;
  private readonly program: ModelProgram;
  private readonly encode: ReturnType<typeof createEncoder>;
  private pending = Promise.resolve();
  private disposed = false;

  constructor(context: WebGpuContext, program: ModelProgram, manifest: ModelManifest) {
    this.context = context;
    this.program = program;
    this.manifest = manifest;
    this.encode = createEncoder(manifest);
  }

  get usable(): boolean { return this.context.usable; }
  get adapterInfo(): AdapterInfo { return this.context.adapterInfo; }

  async predict(query: string): Promise<Prediction[]> {
    const { tokens, ids } = this.encode(query);
    const logits = await this.forward(ids);
    return predictionsFromLogits(tokens, ids, logits, this.manifest);
  }

  forward(ids: readonly number[]): Promise<Float32Array> {
    // Copy immediately: callers may mutate their arrays while a previous query runs.
    const snapshot = [...ids];
    const result = this.pending.then(() => this.execute(snapshot));
    // A rejected request must not prevent later requests from reaching the device.
    this.pending = result.then(() => undefined, () => undefined);
    return result;
  }

  private async execute(ids: readonly number[]): Promise<Float32Array> {
    this.context.assertUsable();
    validateTokenIds(ids, this.manifest);
    if (ids.length === 0) return new Float32Array();
    const run = new InferenceRun(this.context, this.program, ids);
    return run.execute();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.program.dispose();
    this.context.dispose();
  }
}
