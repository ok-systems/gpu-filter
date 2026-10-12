import { readFile } from "node:fs/promises";
import { adaptVuoriCatalogue } from "../packages/catalog-vuori/src/index.ts";
import { matchCatalog, validateFilter } from "../packages/core/src/index.ts";

const catalog = adaptVuoriCatalogue(JSON.parse(await readFile(new URL("../data/vuori-catalogue/products.json", import.meta.url), "utf8")));
const input = process.argv[2];
const filter = validateFilter(input ? JSON.parse(input) : {
  categories: ["joggers"], genders: ["mens"], colors: [{ kind: "group", value: "black" }],
  price: { currency: "USD", max: { amountMinor: 12000, inclusive: false } },
});
const matches = matchCatalog(catalog, filter);
console.log(JSON.stringify({ filter, count: matches.length, results: matches.map(m => ({
  id: m.id, name: m.name, color: m.display.color, priceMinor: m.display.variant.priceMinor,
  currency: m.display.variant.currency, size: m.display.variant.size,
  url: m.display.variant.url, image: m.display.image,
  matchingColorways: m.colorways.length, matchingVariants: m.colorways.reduce((n, c) => n + c.variants.length, 0),
})) }, null, 2));
