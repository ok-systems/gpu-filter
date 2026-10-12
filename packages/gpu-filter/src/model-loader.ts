import { createCpuModel, validateManifest } from "../../model-cpu/src/index.ts";
import type { CpuModel } from "../../model-cpu/src/index.ts";

async function readAsset(url: URL): Promise<Uint8Array> {
  if (url.protocol === "file:") {
    // Only native Node source execution uses this branch; browser builds have URL assets.
    const nodeModule = "node:fs/promises";
    const fs = await import(/* @vite-ignore */ nodeModule) as typeof import("node:fs/promises");
    return new Uint8Array(await fs.readFile(url));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Model asset request failed (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

let cached: Promise<{ model: CpuModel; downloadBytes: number }> | undefined;
export function loadCpuModel() {
  if (!cached) cached = (async () => {
    // Vite rewrites these known assets for the demo and embeds them in the standalone ESM build.
    const manifestBytes = await readAsset(new URL("../../../models/tiny-filter-v1/manifest.json", import.meta.url));
    const manifest = validateManifest(JSON.parse(new TextDecoder().decode(manifestBytes)));
    const bytes = await readAsset(new URL("../../../models/tiny-filter-v1/weights.bin", import.meta.url));
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>))].map(v => v.toString(16).padStart(2, "0")).join("");
    if (hash !== manifest.weightsSha256) throw new Error("Model weight integrity check failed");
    return { model: createCpuModel(manifest, bytes), downloadBytes: manifestBytes.length + bytes.length };
  })().catch(error => { cached = undefined; throw error; });
  return cached;
}
