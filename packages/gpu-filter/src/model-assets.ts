import { validateManifest } from "../../model-shared/src/index.ts";
import type { ModelManifest } from "../../model-shared/src/index.ts";

export interface ModelAssets {
  manifest: ModelManifest;
  bytes: Uint8Array;
  downloadBytes: number;
}

let assetsPromise: Promise<ModelAssets> | undefined;

/** Share one verified download across CPU and GPU; failed loads can be retried. */
export function loadModelAssets(): Promise<ModelAssets> {
  if (!assetsPromise) {
    assetsPromise = readAndVerifyModelAssets().catch(error => {
      assetsPromise = undefined;
      throw error;
    });
  }
  return assetsPromise;
}

async function readAndVerifyModelAssets(): Promise<ModelAssets> {
  // Keep known URL expressions here: Vite rewrites them for browser/library builds.
  const manifestBytes = await readAsset(
    new URL("../../../models/tiny-filter/manifest.json", import.meta.url),
  );
  const manifest = validateManifest(JSON.parse(new TextDecoder().decode(manifestBytes)));
  const bytes = await readAsset(
    new URL("../../../models/tiny-filter/weights.bin", import.meta.url),
  );
  await verifyWeightHash(bytes, manifest.weightsSha256);
  return { manifest, bytes, downloadBytes: manifestBytes.length + bytes.length };
}

/** Read source assets from disk in Node, or fetch their bundled URLs in the browser. */
async function readAsset(url: URL): Promise<Uint8Array> {
  if (url.protocol === "file:") {
    const nodeModule = "node:fs/promises";
    const filesystem = (await import(/* @vite-ignore */ nodeModule)) as typeof import("node:fs/promises");
    return new Uint8Array(await filesystem.readFile(url));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Model asset request failed (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

async function verifyWeightHash(bytes: Uint8Array, expectedHash: string): Promise<void> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  const actualHash = [...new Uint8Array(digest)]
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
  if (actualHash !== expectedHash) throw new Error("Model weight integrity check failed");
}
