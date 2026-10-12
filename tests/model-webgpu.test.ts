import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createWebGpuModel, WebGpuError } from "../packages/model-webgpu/src/index.ts";
import { validateManifest } from "../packages/model-shared/src/index.ts";
import { parse } from "../packages/gpu-filter/src/index.ts";

const manifest = validateManifest(JSON.parse(readFileSync(new URL("../models/tiny-filter-v1/manifest.json", import.meta.url), "utf8")));
const weights = new Uint8Array(readFileSync(new URL("../models/tiny-filter-v1/weights.bin", import.meta.url)));

test("WebGPU capability failures are explicit and never invoke a software adapter/device", async () => {
  const noAdapter = { requestAdapter: async () => null } as unknown as GPU;
  await assert.rejects(createWebGpuModel(manifest, weights, noAdapter), e => e instanceof WebGpuError && e.code === "backend-unavailable");
  let requestedDevice = false;
  const software = { requestAdapter: async () => ({ info: { isFallbackAdapter: true }, requestDevice: () => { requestedDevice = true; } }) } as unknown as GPU;
  await assert.rejects(createWebGpuModel(manifest, weights, software), /software fallback/);
  assert.equal(requestedDevice, false);
});

test("GPU inputs and weights are validated before requesting a device", async () => {
  let requested = false;
  const gpu = { requestAdapter: async () => { requested = true; return null; } } as unknown as GPU;
  await assert.rejects(createWebGpuModel(manifest, weights.subarray(0, -4), gpu), /size/);
  const broken = structuredClone(manifest); broken.architecture.kernelSize = 5;
  await assert.rejects(createWebGpuModel(broken, weights, gpu), /contract/);
  assert.equal(requested, false);
});

test("empty and oversized model queries claim no inference on either backend", async () => {
  for (const backend of ["cpu", "webgpu"] as const) {
    for (const query of ["", "  ", Array(129).fill("black").join(" "), "x".repeat(8193)]) {
      const result = await parse(query, { backend });
      assert.equal(result.status, "needs-clarification");
      assert.equal(result.backend, null); assert.equal(result.model, null);
      assert.equal(result.timing.inferenceMs, undefined);
      assert.deepEqual(result.filters, {});
    }
  }
});
