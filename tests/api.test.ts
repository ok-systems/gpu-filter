import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "../packages/gpu-filter/src/index.ts";

test("async public API exposes filters, field spans, and the actual rules backend", async () => {
  const query = "men’s black joggers under $120";
  const result = await parse(query, { backend: "rules", currency: "USD" });
  assert.equal(result.status, "ok");
  assert.equal(result.backend, "rules");
  assert.equal(result.model, null);
  assert.equal(result.filters.price?.max?.amountMinor, 12000);
  assert.deepEqual(result.diagnostics, []);
  for (const s of result.spans) assert.equal(query.slice(s.start, s.end), s.text);
  assert.ok(result.spans.some(s => s.field === "price" && s.text === "under $120"));
  assert.ok(result.timing.parseMs >= 0);
});
test("explicit model backends never fall back to rules or pretend inference occurred", async () => {
  for (const backend of ["webgpu", "cpu"] as const) {
    const result = await parse("black joggers", { backend });
    assert.equal(result.status, "unavailable");
    assert.equal(result.backend, null);
    assert.equal(result.requestedBackend, backend);
    assert.equal(result.model, null);
    assert.deepEqual(result.filters, {});
    assert.deepEqual(result.spans, []);
    assert.equal(result.diagnostics[0]?.code, "backend-unavailable");
  }
});
test("auto reports baseline use explicitly", async () => {
  const result = await parse("black jackets");
  assert.equal(result.backend, "rules");
  assert.equal(result.requestedBackend, "auto");
  assert.ok(result.diagnostics.some(d => d.code === "rules-baseline" && d.severity === "info"));
});
test("diagnostics retain correct offsets even when the same phrase occurs twice", async () => {
  const query = "Nike jackets Nike";
  const result = await parse(query, { backend: "rules" });
  assert.equal(result.status, "needs-clarification");
  assert.deepEqual(result.diagnostics.map(d => [d.start, d.end]), [[0, 4], [13, 17]]);
  for (const d of result.diagnostics) assert.equal(query.slice(d.start, d.end), "Nike");
});
test("vocabulary injection and currency configuration are independent of the catalog", async () => {
  const result = await parse("Moon Blue jackets under 100", { backend: "rules", currency: "GBP", namedColors: ["Moon Blue"] });
  assert.equal(result.status, "ok");
  assert.deepEqual(result.filters.colors, [{ kind: "name", value: "Moon Blue" }]);
  assert.equal(result.filters.price?.currency, "GBP");
});
test("availability filters retain their own source span", async () => {
  const result = await parse("include sold-out shorts", { backend: "rules" });
  assert.equal(result.filters.availableOnly, false);
  assert.ok(result.spans.some(s => s.field === "availableOnly" && s.text === "sold-out"));
});
