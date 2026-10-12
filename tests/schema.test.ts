import assert from "node:assert/strict";
import { test } from "node:test";
import { validateFilter } from "../packages/core/src/index.ts";

test("rejects malformed or unsupported parser output", () => {
  const invalid = [null, [], { color: "black" }, { categories: ["unknown"] }, { genders: ["unisex"] },
    { sizes: [] }, { features: ["insulated"] }, { availableOnly: "true" },
    { colors: [{ kind: "group", value: "" }] }, { colors: [{ kind: "approximate", value: "black" }] },
    { price: { currency: "usd", max: { amountMinor: 100, inclusive: true } } },
    { price: { currency: "USD" } }, { price: { currency: "USD", max: { amountMinor: 100.5, inclusive: true } } },
    { price: { currency: "USD", max: { amountMinor: -1, inclusive: true } } },
    { price: { currency: "USD", max: { amountMinor: 100 } } },
    { price: { currency: "USD", min: { amountMinor: 200, inclusive: true }, max: { amountMinor: 100, inclusive: true } } },
    { price: { currency: "USD", min: { amountMinor: 100, inclusive: false }, max: { amountMinor: 100, inclusive: true } } },
    { price: { currency: "USD", max: { amountMinor: 100, inclusive: true, typo: true } } },
  ];
  for (const input of invalid) assert.throws(() => validateFilter(input), TypeError, JSON.stringify(input));
});
test("exact-price and zero-price bounds are valid; validation returns a copy", () => {
  const f = { price: { currency: "USD", min: { amountMinor: 0, inclusive: true }, max: { amountMinor: 0, inclusive: true } } };
  assert.deepEqual(validateFilter(f), f);
  assert.notEqual(validateFilter(f), f);
  assert.deepEqual(validateFilter({}), {});
});
