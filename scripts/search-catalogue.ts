import { matchCatalog, validateFilter } from "../packages/core/src/index.ts";
import { loadCatalogue, summarizeMatches } from "./lib/catalogue.ts";

const catalog = await loadCatalogue();
const input = process.argv[2];
const filter = validateFilter(input ? JSON.parse(input) : {
  categories: ["joggers"], genders: ["mens"], colors: [{ kind: "group", value: "black" }],
  price: { currency: "USD", max: { amountMinor: 12000, inclusive: false } },
});
const matches = matchCatalog(catalog, filter);
console.log(JSON.stringify({ filter, count: matches.length, results: summarizeMatches(matches) }, null, 2));
