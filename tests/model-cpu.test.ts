import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createCpuModel, validateManifest } from "../packages/model-cpu/src/index.ts";
import { decodePredictions, decodePrice } from "../packages/parser-model/src/index.ts";
import { parse } from "../packages/gpu-filter/src/index.ts";
import { matchCatalog } from "../packages/core/src/matcher.ts";
import { adaptVuoriCatalogue } from "../packages/catalog-vuori/src/index.ts";
import { isDeepStrictEqual } from "node:util";
import type { ParseResult } from "../packages/core/src/types.ts";

const manifest = validateManifest(JSON.parse(readFileSync(new URL("../models/tiny-filter/manifest.json", import.meta.url), "utf8")));
const bytes = readFileSync(new URL("../models/tiny-filter/weights.bin", import.meta.url));
const model = createCpuModel(manifest, bytes);
const colors: string[] = JSON.parse(readFileSync(new URL("../data/vuori-catalogue/facets.json", import.meta.url), "utf8")).colors;

test("TypeScript CPU logits and predictions agree with PyTorch export fixtures", () => {
  const fixtures = JSON.parse(readFileSync(new URL("../models/tiny-filter/parity.json", import.meta.url), "utf8")) as {
    query: string; tokenIds: number[]; logits: number[][]; labelIds: number[];
  }[];
  for (const fixture of fixtures) {
    const actual = model.forward(fixture.tokenIds);
    const expected = fixture.logits.flat();
    assert.equal(actual.length, expected.length);
    actual.forEach((value, i) => assert.ok(Math.abs(value - expected[i]!) <= 5e-5 + 1e-5 * Math.abs(expected[i]!), `logit ${i}: ${value} vs ${expected[i]}`));
    assert.deepEqual(model.predict(fixture.query).map(t => manifest.contract.labels.indexOf(t.label)), fixture.labelIds);
  }
});

test("CPU supports empty/short sequences and rejects bad IDs, oversized input and malformed weights", () => {
  assert.equal(model.forward([]).length, 0);
  assert.equal(model.predict("black")[0]?.text, "black");
  assert.throws(() => model.forward([0]), /ID/);
  assert.throws(() => model.forward([999999]), /ID/);
  assert.throws(() => model.forward(Array(129).fill(2)), /128/);
  assert.throws(() => createCpuModel(manifest, bytes.subarray(0, -1)), /size/);
  const bad = structuredClone(manifest); bad.tensors[0]!.byteOffset = 4;
  assert.throws(() => validateManifest(bad), /layout/);
  const badWeights = new Uint8Array(bytes); new DataView(badWeights.buffer).setFloat32(0, NaN, true);
  assert.throws(() => createCpuModel(manifest, badWeights), /Non-finite/);
});

test("price decoding is exact and rejects unconsumed amounts, bad precision and mixed currencies", () => {
  assert.deepEqual(decodePrice(["under", "$", "99.50"], "GBP"), { currency: "USD", max: { amountMinor: 9950, inclusive: false } });
  assert.deepEqual(decodePrice(["between", "80", "and", "120", "eur"], "USD"), { currency: "EUR", min: { amountMinor: 8000, inclusive: true }, max: { amountMinor: 12000, inclusive: true } });
  for (const words of [["under", "99.999"], ["under", "$", "100", "eur"], ["under", "100", "200"], ["between", "200", "and", "100"]]) assert.equal(decodePrice(words, "USD"), undefined);
});

test("decoder refuses unconfident spans, unknown words, dropped facets and unsupported logic", () => {
  const query = "black joggers";
  const predictions = model.predict(query);
  const low = predictions.map(t => ({ ...t, confidence: .5 }));
  assert.ok(decodePredictions(query, low).issues.some(i => i.code === "uncertain-model"));
  assert.throws(() => decodePredictions(query, predictions.slice(1)), /cover/);
  assert.ok(decodePredictions(query, predictions.map(t => ({ ...t, confidence: NaN }))).issues.some(i => i.code === "uncertain-model"));
  const dropped = predictions.map(t => t.normalized === "black" ? { ...t, label: "O", confidence: 1 } : t);
  assert.ok(decodePredictions(query, dropped).issues.some(i => i.code === "unknown-term"));
  for (const [text, code] of [["jackets not black", "unsupported-negation"], ["white pants or grey socks", "unsupported-or"], ["convert prices to euros", "unsupported-currency-conversion"], ["cheap joggers", "subjective-price"]]) {
    assert.ok(decodePredictions(text!, model.predict(text!), { namedColors: colors }).issues.some(i => i.code === code));
  }
  assert.ok(decodePredictions("xyznew jackets", model.predict("xyznew jackets")).issues.some(i => i.code === "uncertain-model" || i.code === "unknown-term"));
});

test("learned API blocks unsupported handwritten requests and never accepts wrong filters in the development suite", async () => {
  const fixtures: { query: string; expected: ParseResult }[] = JSON.parse(readFileSync(new URL("../tests/fixtures/queries.json", import.meta.url), "utf8"));
  let exactAccepted = 0;
  for (const fixture of fixtures) {
    const actual = await parse(fixture.query, { backend: "cpu", namedColors: colors });
    assert.equal(actual.backend, "cpu");
    if (fixture.expected.issues.length) assert.equal(actual.status, "needs-clarification", fixture.query);
    else if (actual.status === "ok") {
      assert.ok(isDeepStrictEqual(actual.filters, fixture.expected.filters), fixture.query);
      exactAccepted++;
    }
  }
  assert.ok(exactAccepted >= 32, `Supported coverage regressed: ${exactAccepted}/39`);
});

test("public CPU parser executes the model, supplies metadata/spans, and matches real products", async () => {
  const query = "men’s black joggers under $120";
  const result = await parse(query, { backend: "cpu", namedColors: colors });
  assert.equal(result.backend, "cpu");
  assert.equal(result.status, "ok", JSON.stringify(result.diagnostics));
  assert.equal(result.model?.version, "0.6.1");
  assert.ok(result.model!.parameters > 13225);
  assert.ok(result.model!.downloadBytes > 52900);
  assert.ok(result.timing.inferenceMs! >= 0);
  assert.deepEqual(result.filters, { genders: ["mens"], colors: [{ kind: "group", value: "black" }], categories: ["joggers"], price: { currency: "USD", max: { amountMinor: 12000, inclusive: false } } });
  for (const span of result.spans) assert.equal(query.slice(span.start, span.end), span.text);
  const catalog = adaptVuoriCatalogue(JSON.parse(readFileSync(new URL("../data/vuori-catalogue/products.json", import.meta.url), "utf8")));
  assert.equal(matchCatalog(catalog, result.filters).length, 3);
  const oversized = await parse(Array(129).fill("black").join(" "), { backend: "cpu" });
  assert.equal(oversized.backend, null);
  assert.equal(oversized.status, "needs-clarification");
  assert.equal(oversized.diagnostics[0]?.code, "query-too-long");
});
