import assert from "node:assert/strict";
import { test } from "node:test";
import { matchCatalog } from "../packages/core/src/index.ts";
import type { CatalogColorway, CatalogProduct, CatalogVariant } from "../packages/core/src/index.ts";

function variant(id: string, size: string, priceMinor: number, available = true, currency = "USD"): CatalogVariant {
  return { id, sku: id, size, priceMinor, available, currency, url: `https://example.com/${id}` };
}
function colorway(id: string, color: string, variants: CatalogVariant[], features: CatalogColorway["features"] = []): CatalogColorway {
  return { id, name: id, color, colorGroups: [color.toLowerCase()], categories: ["jacket"],
    genders: ["mens"], features, image: { url: `https://example.com/${id}.jpg`, alt: color }, variants };
}
const catalog: CatalogProduct[] = [{ id: "style", name: "Jacket", brand: "Example", colorways: [
  colorway("black", "Black", [variant("black-s", "S", 8000), variant("black-m", "M", 15000), variant("black-l", "L", 7000, false)]),
  colorway("red", "Red", [variant("red-m", "M", 7000)], ["water-resistant"]),
] }];

test("never combines color, size and price from different variants", () => {
  assert.deepEqual(matchCatalog(catalog, { colors: [{ kind: "group", value: "black" }], sizes: ["M"],
    price: { currency: "USD", max: { amountMinor: 10000, inclusive: false } } }), []);
});
test("sold-out variants cannot satisfy a default available-size search", () => {
  assert.deepEqual(matchCatalog(catalog, { sizes: ["L"] }), []);
  assert.equal(matchCatalog(catalog, { sizes: ["L"], availableOnly: false })[0]?.display.variant.id, "black-l");
});
test("display image and price come from matching colorway and variant", () => {
  const match = matchCatalog(catalog, { sizes: ["M"], price: { currency: "USD", max: { amountMinor: 10000, inclusive: true } } })[0]!;
  assert.equal(match.display.color, "Red");
  assert.equal(match.display.image?.url, "https://example.com/red.jpg");
  assert.equal(match.display.variant.id, "red-m");
  assert.deepEqual(match.prices, [{ currency: "USD", minMinor: 7000, maxMinor: 7000 }]);
});
test("feature and color must match the same colorway", () => {
  assert.deepEqual(matchCatalog(catalog, { colors: [{ kind: "group", value: "black" }], features: ["water-resistant"] }), []);
});
test("water resistance never implies waterproofing", () => {
  assert.equal(matchCatalog(catalog, { features: ["water-resistant"] }).length, 1);
  assert.deepEqual(matchCatalog(catalog, { features: ["waterproof"] }), []);
});
test("inclusive and exclusive bounds differ at the exact cent", () => {
  const filter = { sizes: ["S"], price: { currency: "USD", max: { amountMinor: 8000, inclusive: false } } };
  assert.deepEqual(matchCatalog(catalog, filter), []);
  assert.equal(matchCatalog(catalog, { ...filter, price: { ...filter.price, max: { amountMinor: 8000, inclusive: true } } }).length, 1);
  assert.deepEqual(matchCatalog(catalog, { sizes: ["S"], price: { currency: "USD", min: { amountMinor: 8000, inclusive: false } } }), []);
});
test("currency mismatches do not trigger conversion", () => {
  assert.deepEqual(matchCatalog(catalog, { price: { currency: "EUR", max: { amountMinor: 20000, inclusive: true } } }), []);
});
test("all requested features are required; multiple values within a facet are OR", () => {
  assert.deepEqual(matchCatalog(catalog, { features: ["water-resistant", "quick-drying"] }), []);
  assert.equal(matchCatalog(catalog, { sizes: ["XS", "S"], colors: [{ kind: "group", value: "black" }, { kind: "group", value: "blue" }] }).length, 1);
});
test("named color is exact and size comparison ignores case and surrounding space", () => {
  const named: CatalogProduct[] = [{ ...catalog[0]!, colorways: [{ ...catalog[0]!.colorways[0]!, color: "Black Heather" }] }];
  assert.equal(matchCatalog(named, { colors: [{ kind: "group", value: "black" }], sizes: [" s "] }).length, 1);
  assert.deepEqual(matchCatalog(named, { colors: [{ kind: "name", value: "Black" }] }), []);
  assert.equal(matchCatalog(named, { colors: [{ kind: "name", value: "black heather" }] }).length, 1);
});
test("empty catalog returns no matches; catalog input is not mutated", () => {
  const before = structuredClone(catalog);
  matchCatalog(catalog, { sizes: ["M"] });
  assert.deepEqual(catalog, before);
  assert.deepEqual(matchCatalog([], {}), []);
});
