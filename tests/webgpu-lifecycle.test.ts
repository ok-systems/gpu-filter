import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createWebGpuModel, WebGpuError } from "../packages/model-webgpu/src/index.ts";
import { WebGpuContext } from "../packages/model-webgpu/src/webgpu-context.ts";
import { InferenceRun } from "../packages/model-webgpu/src/inference-run.ts";
import type { ModelProgram } from "../packages/model-webgpu/src/model-program.ts";
import type { ModelManifest } from "../packages/model-shared/src/index.ts";

/** Minimal device for testing failure paths that real hardware rarely triggers. */
function fakeDevice() {
  const scopes: string[] = [];
  let pops = 0;
  let destroyed = false;
  const device = {
    lost: new Promise(() => {}),
    addEventListener() {},
    pushErrorScope(scope: string) { scopes.push(scope); },
    async popErrorScope() { pops++; return null; },
    destroy() { destroyed = true; },
  };
  const gpu = { requestAdapter: async () => ({
    info: {}, requestDevice: async () => device,
  }) } as unknown as GPU;
  return { device, gpu, scopes, get pops() { return pops; }, get destroyed() { return destroyed; } };
}

function installBufferFlags() {
  const original = Object.getOwnPropertyDescriptor(globalThis, "GPUBufferUsage");
  Object.defineProperty(globalThis, "GPUBufferUsage", {
    configurable: true, value: { STORAGE: 128, COPY_DST: 8, COPY_SRC: 4, MAP_READ: 1, UNIFORM: 64 },
  });
  return () => {
    if (original) Object.defineProperty(globalThis, "GPUBufferUsage", original);
    else Reflect.deleteProperty(globalThis, "GPUBufferUsage");
  };
}

test("GPU scopes close on a thrown operation and the context remains usable", async () => {
  const fake = fakeDevice();
  const context = await WebGpuContext.create(fake.gpu);
  await assert.rejects(context.withErrorScopes("gpu-inference-failed", async () => {
    throw new Error("readback failed");
  }), error => error instanceof WebGpuError && error.code === "gpu-inference-failed" && error.message === "readback failed");
  assert.deepEqual(fake.scopes, ["out-of-memory", "validation"]);
  assert.equal(fake.pops, 2);
  assert.equal(context.usable, true);
  assert.equal(await context.withErrorScopes("gpu-inference-failed", async () => 42), 42);
  context.dispose();
  assert.equal(fake.destroyed, true);
  assert.throws(() => context.assertUsable(), /disposed/);
});

test("failed shader compilation releases uploaded weights and the device", async () => {
  const restoreFlags = installBufferFlags();
  const fake = fakeDevice();
  let weightsDestroyed = false;
  Object.assign(fake.device, {
    createBuffer: () => ({ destroy() { weightsDestroyed = true; } }),
    queue: { writeBuffer() {} },
    createShaderModule: () => ({ getCompilationInfo: async () => ({
      messages: [{ type: "error", lineNum: 4, linePos: 2, message: "invalid shader" }],
    }) }),
  });
  const manifest = JSON.parse(readFileSync(new URL("../models/tiny-filter/manifest.json", import.meta.url), "utf8")) as ModelManifest;
  const weights = new Uint8Array(readFileSync(new URL("../models/tiny-filter/weights.bin", import.meta.url)));
  try {
    await assert.rejects(createWebGpuModel(manifest, weights, fake.gpu), /4:2 invalid shader/);
    assert.equal(weightsDestroyed, true);
    assert.equal(fake.destroyed, true);
    assert.equal(fake.pops, 2);
  } finally { restoreFlags(); }
});

test("partial inference allocation releases earlier buffers and closes GPU scopes", async () => {
  const restoreFlags = installBufferFlags();
  const fake = fakeDevice();
  let allocations = 0;
  let bufferDestroyed = false;
  Object.assign(fake.device, { createBuffer: () => {
    if (++allocations === 2) throw new Error("allocation failed");
    return { destroy() { bufferDestroyed = true; } };
  } });
  const context = await WebGpuContext.create(fake.gpu);
  const program = { layers: {} } as unknown as ModelProgram;
  try {
    await assert.rejects(new InferenceRun(context, program, [2]).execute(), /allocation failed/);
    assert.equal(bufferDestroyed, true);
    assert.equal(fake.pops, 2);
    assert.equal(context.usable, true);
  } finally { context.dispose(); restoreFlags(); }
});
