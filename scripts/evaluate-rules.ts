import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { createRulesParser } from "../packages/parser-rules/src/index.ts";
import type { ParseResult } from "../packages/core/src/index.ts";

const facets = JSON.parse(await readFile(new URL("../data/vuori-catalogue/facets.json", import.meta.url), "utf8"));
const parser = createRulesParser({ namedColors: facets.colors });
const fixtures: { id: string; query: string; expected: ParseResult }[] = JSON.parse(
  await readFile(new URL("../tests/fixtures/queries.json", import.meta.url), "utf8"),
);
const failures = fixtures.flatMap(f => {
  const actual = parser.parse(f.query);
  return isDeepStrictEqual(actual, f.expected) ? [] : [{ id: f.id, query: f.query, expected: f.expected, actual }];
});
console.log(JSON.stringify({ suite: "handwritten rules baseline (not held-out model accuracy)", total: fixtures.length,
  exactMatches: fixtures.length - failures.length, failures }, null, 2));
if (failures.length) process.exitCode = 1;
