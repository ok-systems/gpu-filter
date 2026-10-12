import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { adaptVuoriCatalogue, mapCategories, mapFeatures } from "../packages/catalog-vuori/src/index.ts";
import { matchCatalog, validateFilter } from "../packages/core/src/index.ts";
import type { ParseResult } from "../packages/core/src/index.ts";

const source = JSON.parse(await readFile(new URL("../data/vuori-catalogue/products.json", import.meta.url), "utf8"));
const catalog = adaptVuoriCatalogue(source);
const fixtures: { id: string; query: string; expected: ParseResult; mustInclude: string[] }[] = JSON.parse(
  await readFile(new URL("./fixtures/queries.json", import.meta.url), "utf8"),
);

test("adapter preserves every source variant and its money/stock values", () => {
  assert.equal(catalog.length, 100);
  assert.equal(catalog.flatMap(p => p.colorways).length, 561);
  const adapted = catalog.flatMap(p => p.colorways).flatMap(c => c.variants);
  assert.equal(adapted.length, 3859);
  const original = new Map<string, { priceMinor: number; available: boolean }>(source.flatMap((p: { colorways: { variants: { id: string; priceMinor: number; available: boolean }[] }[] }) =>
    p.colorways.flatMap(c => c.variants.map(v => [v.id, v] as const))));
  for (const v of adapted) {
    assert.equal(v.priceMinor, original.get(v.id)?.priceMinor);
    assert.equal(v.available, original.get(v.id)?.available);
  }
});
test("adapter rejects corrupt data and does not modify the source snapshot", () => {
  const before = JSON.stringify(source);
  assert.throws(() => adaptVuoriCatalogue({}), TypeError);
  const corrupted = structuredClone(source.slice(0, 1));
  corrupted[0].colorways[0].variants[0].productId = "other";
  assert.throws(() => adaptVuoriCatalogue(corrupted), /another colorway/);
  assert.equal(JSON.stringify(adaptVuoriCatalogue(source)), JSON.stringify(catalog));
  assert.equal(JSON.stringify(source), before);
});
test("category mappings avoid short-sleeve shirts becoming shorts", () => {
  assert.deepEqual(mapCategories("Short Sleeve Manhattan Button Down", "Men's Shirt", "Button Down"), ["shirt"]);
  assert.deepEqual(mapCategories("Sunday Performance Jogger", "Men's Athletic Joggers", "Pants"), ["joggers"]);
  assert.deepEqual(mapCategories("Canyon Insulated Jacket", "Women's Jacket", "Jackets & Hoodies"), ["jacket"]);
});
test("feature normalization handles source spellings without conflating water properties", () => {
  assert.deepEqual(mapFeatures(["Water-Resistant", " Moisture Wicking", "Water Resistant"]), ["water-resistant", "moisture-wicking"]);
  assert.deepEqual(mapFeatures(["Water-Proof"]), ["waterproof"]);
  assert.deepEqual(mapFeatures(["Insulated", "Breathable"]), []);
});
test("50 handwritten query targets are valid, unique, and include supported and unsupported cases", () => {
  assert.equal(fixtures.length, 50);
  assert.equal(new Set(fixtures.map(f => f.id)).size, 50);
  assert.equal(new Set(fixtures.map(f => f.query)).size, 50);
  assert.ok(fixtures.some(f => f.expected.issues.length));
  assert.ok(fixtures.some(f => !f.expected.issues.length));
  for (const f of fixtures) {
    assert.deepEqual(validateFilter(f.expected.filters), f.expected.filters, f.id);
    for (const id of f.mustInclude) assert.ok(matchCatalog(catalog, f.expected.filters).some(m => m.id === id), `${f.id}: missing ${id}`);
  }
});
test("real searches return variants satisfying every requested constraint", () => {
  const matches = matchCatalog(catalog, { categories: ["joggers"], genders: ["mens"], colors: [{ kind: "group", value: "black" }],
    sizes: ["M"], price: { currency: "USD", max: { amountMinor: 12000, inclusive: false } } });
  assert.ok(matches.length > 0);
  for (const m of matches) for (const c of m.colorways) {
    assert.ok(c.colorGroups.includes("black"));
    assert.ok(c.categories.includes("joggers"));
    assert.ok(c.genders.includes("mens"));
    for (const v of c.variants) assert.ok(v.size === "M" && v.available && v.currency === "USD" && v.priceMinor < 12000);
  }
});
test("generic tops use source taxonomy and cannot include leggings", () => {
  const matches = matchCatalog(catalog, { categories: ["top"], features: ["moisture-wicking"] });
  assert.ok(matches.length > 0);
  for (const m of matches) for (const c of m.colorways) {
    assert.ok(c.categories.includes("top"));
    assert.ok(!c.categories.includes("leggings"));
  }
});
