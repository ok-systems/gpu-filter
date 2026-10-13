import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { adaptVuoriCatalogue } from "../packages/catalog-vuori/src/adapter.ts";
import { enrichVuoriCatalogue } from "../packages/catalog-vuori/src/enrichment.ts";
import { matchCatalog } from "../packages/core/src/matcher.ts";
import { validateFilter } from "../packages/core/src/schema.ts";
import { createRulesParser } from "../packages/parser-rules/src/index.ts";
import { styleSplit, generateCatalogueDataset } from "../training/catalogue-dataset.ts";
import { parse } from "../packages/gpu-filter/src/index.ts";
import { createCpuModel, validateManifest } from "../packages/model-cpu/src/index.ts";
import { isDeepStrictEqual } from "node:util";
const source = JSON.parse(readFileSync(new URL("../data/vuori-catalogue/expanded/products.json", import.meta.url), "utf8"));
const tags = JSON.parse(readFileSync(new URL("../data/vuori-catalogue/expanded/derived/tags.json", import.meta.url), "utf8"));
const catalog = enrichVuoriCatalogue(adaptVuoriCatalogue(source), tags);
test("gift matching enforces accessory, same variant, USD and strict $100 boundary", () => {
  const gift = matchCatalog(catalog, { gift: true });
  assert.ok(gift.length > 0);
  for (const p of gift) for (const c of p.colorways) for (const v of c.variants) {
    assert.equal(c.accessory, true); assert.equal(v.currency, "USD"); assert.ok(v.priceMinor < 10000); assert.equal(v.available, true);
  }
  const poisoned = structuredClone(catalog.slice(0, 1));
  for (const c of poisoned[0]!.colorways) { c.accessory = false; for (const v of c.variants) v.tags = ["gift"]; }
  assert.deepEqual(matchCatalog(poisoned, { gift: true }), []);
  assert.deepEqual(matchCatalog(catalog, { gift: true, price: { currency: "USD", min: { amountMinor: 10000, inclusive: true } } }), []);
});
test("material conjunction and gift filters require the same colorway/variant", () => {
  for (const p of matchCatalog(catalog, { gift: true, materials: ["cotton", "polyester"] })) for (const c of p.colorways) {
    assert.ok(c.materials!.includes("cotton") && c.materials!.includes("polyester"));
  }
  const copy = structuredClone(catalog.slice(0, 1));
  const a = copy[0]!.colorways[0]!; const b = structuredClone(a); b.id = "other";
  a.materials = ["cotton"]; b.materials = ["polyester"]; copy[0]!.colorways = [a, b];
  assert.deepEqual(matchCatalog(copy, { materials: ["cotton", "polyester"] }), []);
  assert.throws(() => validateFilter({ materials: ["magic-fabric"] }), /unsupported/);
  assert.throws(() => validateFilter({ gift: false }), /true/);
});
test("rules parse gift/material semantics without fabric percentage or stock inference", () => {
  const parser = createRulesParser();
  assert.deepEqual(parser.parse("cotton gifts under $100"), { filters: { materials: ["cotton"], gift: true, price: { currency: "USD", max: { amountMinor: 10000, inclusive: false } } }, issues: [] });
  assert.deepEqual(parser.parse("polyester and spandex leggings").filters, { materials: ["polyester", "elastane"], categories: ["leggings"] });
  assert.ok(parser.parse("gifts without cotton").issues.length);
});
test("catalogue training uses disjoint style and template groups with reproducible annotation", () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ id: String(i), styleId: `style-${i}`, name: "Cotton Tee", category: "Tops", color: "Black", tags: ["material:cotton"] }));
  const a = generateCatalogueDataset(rows, 8), b = generateCatalogueDataset(rows, 8);
  assert.deepEqual(a, b);
  const seen = new Set<string>();
  for (const [split, samples] of Object.entries(a)) for (const row of samples) {
    assert.equal(styleSplit(row.styleId), split);
    assert.ok(!seen.has(row.query.toLowerCase())); seen.add(row.query.toLowerCase());
    for (const t of row.tokens) assert.equal(row.query.slice(t.start, t.end), t.text);
  }
});
test("current runtime matches 21-label PyTorch fixtures", () => {
  const manifest = validateManifest(JSON.parse(readFileSync(new URL("../models/tiny-filter/manifest.json", import.meta.url), "utf8")));
  const model = createCpuModel(manifest, readFileSync(new URL("../models/tiny-filter/weights.bin", import.meta.url)));
  const fixtures = JSON.parse(readFileSync(new URL("../models/tiny-filter/parity.json", import.meta.url), "utf8")) as { tokenIds: number[]; logits: number[][] }[];
  assert.equal(manifest.contract.labels.length, 21);
  for (const fixture of fixtures) {
    const actual = model.forward(fixture.tokenIds);
    fixture.logits.flat().forEach((expected, i) => assert.ok(Math.abs(actual[i]! - expected) <= 5e-5 + 1e-5 * Math.abs(expected)));
  }
});
test("learned tag parser accepts only exact supported filters and blocks unsupported requests", async () => {
  const fixtures = JSON.parse(readFileSync(new URL("./fixtures/gift-material-queries.json", import.meta.url), "utf8")) as { query: string; shouldAccept: boolean; expectedFilters?: unknown }[];
  let accepted = 0;
  for (const f of fixtures) {
    const result = await parse(f.query, { backend: "cpu" });
    assert.equal(result.backend, "cpu");
    if (f.shouldAccept && result.status === "ok") { assert.ok(isDeepStrictEqual(result.filters, f.expectedFilters), f.query); accepted++; }
    else assert.equal(result.status, "needs-clarification", f.query);
  }
  assert.ok(accepted >= 15, `Tag coverage regressed: ${accepted}/17`);
});
