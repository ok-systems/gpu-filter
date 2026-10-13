import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createRulesParser } from "../packages/parser-rules/src/index.ts";
import type { ParseResult } from "../packages/core/src/index.ts";
import { tokenize } from "../packages/tokenizer/src/index.ts";

const facets = JSON.parse(await readFile(new URL("../data/vuori-catalogue/facets.json", import.meta.url), "utf8"));
const parser = createRulesParser({ namedColors: facets.colors });
const fixtures: { id: string; query: string; expected: ParseResult }[] = JSON.parse(
  await readFile(new URL("./fixtures/queries.json", import.meta.url), "utf8"),
);
for (const fixture of fixtures) test(`rules ${fixture.id}: ${fixture.query}`, () => {
  assert.deepEqual(parser.parse(fixture.query), fixture.expected);
});

test("tokenizer preserves original UTF-16 offsets through unicode and punctuation", () => {
  const query = "🧥 Men’s WATER‑RESISTANT jackets under €50.50!";
  const tokens = tokenize(query);
  for (const t of tokens) assert.equal(query.slice(t.start, t.end), t.text);
  assert.equal(tokens.find(t => t.text === "Men’s")?.normalized, "men's");
  assert.equal(tokens.find(t => t.text === "WATER‑RESISTANT")?.normalized, "water-resistant");
  assert.ok(tokens.some(t => t.text === "50.50"));
});
test("unseen combinations and reordered phrases compose without fixture lookup", () => {
  assert.deepEqual(parser.parse("Please find gray women's quick drying shorts in extra large below 75.25 dollars"), {
    filters: { colors: [{ kind: "group", value: "grey" }], genders: ["womens"], features: ["quick-drying"],
      categories: ["shorts"], sizes: ["XL"], price: { currency: "USD", max: { amountMinor: 7525, inclusive: false } } }, issues: [],
  });
});
test("longest named colors survive casing and whitespace changes", () => {
  assert.deepEqual(parser.parse("  CHARCOAL   HEATHER  joggers ").filters.colors, [{ kind: "name", value: "Charcoal Heather" }]);
});
test("price amounts preserve cents, inherit a range currency, and honor configured currency", () => {
  assert.deepEqual(parser.parse("between €10.01 and 20.99").filters.price, {
    currency: "EUR", min: { amountMinor: 1001, inclusive: true }, max: { amountMinor: 2099, inclusive: true },
  });
  assert.equal(createRulesParser({ defaultCurrency: "GBP" }).parse("under 100").filters.price?.currency, "GBP");
  assert.equal(parser.parse("under $1,250.05").filters.price?.max?.amountMinor, 125005);
});
test("invalid price precision, reversed ranges, and mixed currencies produce issues", () => {
  for (const query of ["under $50.999", "between $120 and $80", "between $50 and €100", "under $99999999999999999999"]) {
    const result = parser.parse(query);
    assert.equal(result.filters.price, undefined, query);
    assert.ok(result.issues.some(i => i.code === "invalid-price"), query);
  }
});
test("unknown terms are reported in original spelling and position", () => {
  const result = parser.analyze("Nike breathable jackets");
  assert.deepEqual(result.issues, [{ code: "unknown-term", phrase: "Nike breathable" }]);
  assert.ok(result.tokens.some(t => t.text === "jackets" && t.role === "category"));
  for (const t of result.tokens) assert.equal("Nike breathable jackets".slice(t.start, t.end), t.text);
});
test("repeated bounds and unsupported operators cannot silently overwrite constraints", () => {
  assert.ok(parser.parse("jackets under $100 over $50").issues.some(i => i.code === "conflicting-filters"));
  assert.deepEqual(parser.parse("jackets less than $100").filters.price,{currency:"USD",max:{amountMinor:10000,inclusive:false}});
});
test("negation masks affected facets; named color alternatives stay exact", () => {
  assert.equal(parser.parse("not waterproof jackets").filters.features, undefined);
  assert.deepEqual(parser.parse("Charcoal Heather or Navy Heather joggers").filters.colors, [{kind:"name",value:"Charcoal Heather"},{kind:"name",value:"Navy Heather"}]);
  assert.ok(parser.parse("blueish jackets").issues.some(i => i.phrase === "blueish"));
});
test("numeric shoe sizes are not mistaken for clothing waist sizes", () => {
  const result = parser.parse("size 32 shoes");
  assert.equal(result.filters.sizes, undefined);
  assert.deepEqual(result.issues, [{ code: "ambiguous-size", phrase: "size 32" }]);
});
