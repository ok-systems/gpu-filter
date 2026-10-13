import { WebGpuError } from "./errors.ts";
import type { AdapterInfo } from "./types.ts";

export function availableGpu(): GPU | undefined {
  return typeof navigator === "undefined" ? undefined : navigator.gpu;
}

/** Owns the device, its health and GPU error reporting. */
export class WebGpuContext {
  readonly device: GPUDevice;
  readonly adapterInfo: AdapterInfo;
  private healthy = true;
  private disposed = false;
  private lossMessage = "WebGPU device is no longer usable.";

  static async create(gpu: GPU | undefined): Promise<WebGpuContext> {
    if (!gpu) {
      throw new WebGpuError("backend-unavailable", "WebGPU is not exposed in this environment. Use a supporting browser on HTTPS or localhost.");
    }
    const adapter = await gpu.requestAdapter({ powerPreference: "low-power" });
    if (!adapter) throw new WebGpuError("backend-unavailable", "No WebGPU adapter is available.");
    if (adapter.info?.isFallbackAdapter) {
      throw new WebGpuError("backend-unavailable", "Only a software fallback adapter is available; hardware GPU inference was not started.");
    }
    const device = await adapter.requestDevice({ label: "gpu-filter model" });
    return new WebGpuContext(device, adapter.info);
  }

  private constructor(device: GPUDevice, info: GPUAdapterInfo | undefined) {
    this.device = device;
    this.adapterInfo = {
      vendor: info?.vendor ?? "", architecture: info?.architecture ?? "",
      device: info?.device ?? "", description: info?.description ?? "",
      isFallbackAdapter: info?.isFallbackAdapter ?? false,
    };
    void device.lost.then(info => {
      this.healthy = false;
      this.lossMessage = `WebGPU device lost: ${info.message || info.reason}`;
    });
    device.addEventListener("uncapturederror", () => {
      this.healthy = false;
      this.lossMessage = "An uncaptured WebGPU error invalidated the model runtime.";
    });
  }

  get usable(): boolean { return this.healthy; }

  assertUsable(): void {
    if (!this.healthy) throw new WebGpuError("gpu-device-lost", this.lossMessage);
  }

  /** Error scopes belong to the device: callers must serialize complete operations. */
  async withErrorScopes<T>(code: "gpu-initialization-failed" | "gpu-inference-failed", work: () => Promise<T>): Promise<T> {
    this.assertUsable();
    this.device.pushErrorScope("out-of-memory");
    this.device.pushErrorScope("validation");
    let result: T | undefined;
    let failure: unknown;
    let failed = false;
    try {
      result = await work();
    } catch (error) {
      failed = true;
      failure = error;
    }
    // Pop both scopes even when the work throws. Device loss takes precedence.
    const validation = await this.device.popErrorScope();
    const memory = await this.device.popErrorScope();
    this.assertUsable();
    if (code === "gpu-initialization-failed") {
      if (validation || memory) throw new WebGpuError(code, (validation ?? memory)!.message);
      if (failed) throw failure;
    } else if (failed || validation || memory) {
      const message = failure instanceof Error ? failure.message :
        (validation ?? memory)?.message ?? "GPU inference failed.";
      throw new WebGpuError(code, message);
    }
    return result as T;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.healthy = false;
    this.lossMessage = "WebGPU runtime was disposed.";
    this.device.destroy();
  }
}
