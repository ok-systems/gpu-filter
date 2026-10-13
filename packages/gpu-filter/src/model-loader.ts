import { createCpuModel } from "../../model-cpu/src/index.ts";
import { validateManifest } from "../../model-shared/src/index.ts";
import type { ModelManifest } from "../../model-shared/src/index.ts";
import type { CpuModel } from "../../model-cpu/src/index.ts";
import { availableGpu, createWebGpuModel, WebGpuError } from "../../model-webgpu/src/index.ts";
import type { WebGpuModel } from "../../model-webgpu/src/index.ts";

/** Read a model asset from disk in Node or fetch it in the browser. */
async function readAsset(url: URL): Promise<Uint8Array> {
  if (url.protocol === "file:") {
    // Only native Node source execution uses this branch; browser builds have URL assets.
    const nodeModule = "node:fs/promises";
    const fs = (await import(/* @vite-ignore */ nodeModule)) as typeof import("node:fs/promises");
    return new Uint8Array(await fs.readFile(url));
  }

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Model asset request failed (${response.status})`);
  }

  return new Uint8Array(await response.arrayBuffer());
}

let assets:
  Promise<{ manifest: ModelManifest; bytes: Uint8Array; downloadBytes: number }> | undefined;

/** Load and verify the shared model assets once, retrying after a failure. */
export function loadModelAssets() {
  if (!assets) {
    assets = (async () => {
      // Vite rewrites these known assets for the demo and embeds them in the standalone ESM build.
      const manifestBytes = await readAsset(
        new URL("../../../models/tiny-filter/manifest.json", import.meta.url),
      );
      const manifest = validateManifest(JSON.parse(new TextDecoder().decode(manifestBytes)));
      const bytes = await readAsset(
        new URL("../../../models/tiny-filter/weights.bin", import.meta.url),
      );
      const hash = [
        ...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>)),
      ]
        .map((v) => v.toString(16).padStart(2, "0"))
        .join("");
      if (hash !== manifest.weightsSha256) {
        throw new Error("Model weight integrity check failed");
      }
      return { manifest, bytes, downloadBytes: manifestBytes.length + bytes.length };
    })().catch((error) => {
      assets = undefined;
      throw error;
    });
  }
  return assets;
}

let cached: Promise<{ model: CpuModel; downloadBytes: number }> | undefined;

/** Reuse the CPU model or create it from the verified assets. */
export function loadCpuModel() {
  if (!cached) {
    cached = loadModelAssets()
      .then(({ manifest, bytes, downloadBytes }) => ({
        model: createCpuModel(manifest, bytes),
        downloadBytes,
      }))
      .catch((error) => {
        cached = undefined;
        throw error;
      });
  }
  return cached;
}

let gpuCached: Promise<{ model: WebGpuModel; downloadBytes: number }> | undefined;
let gpuModel: WebGpuModel | undefined;

/** Reuse a healthy GPU runtime or create a new one after failure or disposal. */
export function loadWebGpuModel() {
  if (!availableGpu()) {
    return Promise.reject(
      new WebGpuError(
        "backend-unavailable",
        "WebGPU is not exposed in this environment. Use a supporting browser on HTTPS or localhost.",
      ),
    );
  }
  if (gpuModel && !gpuModel.usable) {
    gpuModel.dispose();
    gpuModel = undefined;
    gpuCached = undefined;
  }
  if (!gpuCached) {
    gpuCached = loadModelAssets()
      .then(async ({ manifest, bytes, downloadBytes }) => {
        const model = await createWebGpuModel(manifest, bytes);
        gpuModel = model;
        return { model, downloadBytes };
      })
      .catch((error) => {
        gpuCached = undefined;
        throw error;
      });
  }
  return gpuCached;
}
