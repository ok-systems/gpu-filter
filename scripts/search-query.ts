import { createRulesParser } from "../packages/parser-rules/src/index.ts";
import { searchQuery } from "../packages/search/src/index.ts";
import { loadCatalogue, summarizeMatches } from "./lib/catalogue.ts";

const query = process.argv.length > 2 ? process.argv.slice(2).join(" ") : "men's black joggers under $120";
const catalog = await loadCatalogue();
const parser = createRulesParser({ namedColors: [...new Set(catalog.flatMap(p => p.colorways.map(c => c.color)))] });
const result = await searchQuery(query, catalog, parser);
console.log(JSON.stringify({ query, backend: "rules", status: result.status, filters: result.filters,
  issues: result.issues, tokens: parser.analyze(query).tokens,
  count: result.status === "matched" ? result.results.length : null,
  results: summarizeMatches(result.results) }, null, 2));
if (result.status === "needs-clarification") process.exitCode = 2;
