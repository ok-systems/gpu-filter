import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { validateManifest } from "../packages/model-shared/src/index.ts";
import type { ModelManifest } from "../packages/model-shared/src/index.ts";

const manifest = JSON.parse(readFileSync(new URL("../models/tiny-filter/manifest.json", import.meta.url), "utf8")) as ModelManifest;

test("manifest validation returns the original contract without modifying it", () => {
  const original = structuredClone(manifest);
  assert.equal(validateManifest(manifest), manifest);
  assert.deepEqual(manifest, original);
  assert.throws(() => validateManifest(null), /Invalid model manifest/);
});

test("manifest validation rejects incompatible contracts and corrupt weight layouts", () => {
  const cases: [string, (candidate: ModelManifest) => void, RegExp][] = [
    ["unsupported dtype", candidate => { candidate.dtype = "float16"; }, /contract/],
    ["invalid hash", candidate => { candidate.weightsSha256 = "bad"; }, /contract/],
    ["missing architecture", candidate => { Reflect.deleteProperty(candidate, "architecture"); }, /contract/],
    ["wrong convolution", candidate => { candidate.architecture.kernelSize = 5; }, /contract/],
    ["missing contract", candidate => { Reflect.deleteProperty(candidate, "contract"); }, /contract/],
    ["unknown contract version", candidate => { candidate.contract.version = 3; }, /contract/],
    ["duplicate vocabulary word", candidate => { candidate.contract.vocabulary.push("<unk>"); }, /contract/],
    ["wrong padding entry", candidate => { candidate.contract.vocabulary[0] = "padding"; }, /contract/],
    ["reordered labels", candidate => { candidate.contract.labels.reverse(); }, /labels/],
    ["missing tensor", candidate => { candidate.tensors.pop(); }, /tensors/],
    ["duplicate tensor", candidate => { candidate.tensors[1]!.name = candidate.tensors[0]!.name; }, /layout/],
    ["wrong shape", candidate => { candidate.tensors[0]!.shape[1] = 25; }, /layout/],
    ["gap in weights", candidate => { candidate.tensors[1]!.byteOffset += 4; }, /layout/],
    ["truncated tensor", candidate => { candidate.tensors[0]!.byteLength -= 4; }, /layout/],
    ["wrong weight size", candidate => { candidate.weightsBytes += 4; }, /size/],
    ["wrong parameter count", candidate => { candidate.parameters += 1; }, /size/],
  ];
  for (const [name, corrupt, expectedError] of cases) {
    const candidate = structuredClone(manifest);
    corrupt(candidate);
    assert.throws(() => validateManifest(candidate), expectedError, name);
  }
});

test("the earlier 17-label contract remains supported", () => {
  const earlier = structuredClone(manifest);
  earlier.contract.version = 1;
  earlier.contract.labels = earlier.contract.labels.slice(0, 17);
  let nextByteOffset = 0;
  for (const tensor of earlier.tensors) {
    if (tensor.name.startsWith("classifier.")) tensor.shape[0] = 17;
    tensor.byteOffset = nextByteOffset;
    tensor.byteLength = tensor.shape.reduce((count, size) => count * size, 1) * 4;
    nextByteOffset += tensor.byteLength;
  }
  earlier.weightsBytes = nextByteOffset;
  earlier.parameters = nextByteOffset / 4;
  assert.equal(validateManifest(earlier), earlier);
});
