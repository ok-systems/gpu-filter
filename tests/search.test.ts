import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { adaptVuoriCatalogue } from "../packages/catalog-vuori/src/index.ts";
import { createRulesParser } from "../packages/parser-rules/src/index.ts";
import { searchQuery } from "../packages/search/src/index.ts";
import type { ParseResult } from "../packages/core/src/types.ts";

const catalog = adaptVuoriCatalogue(JSON.parse(await readFile(new URL("../data/vuori-catalogue/products.json", import.meta.url), "utf8")));
const parser = createRulesParser({ namedColors: catalog.flatMap(p => p.colorways.map(c => c.color)) });
const fixtures: { query: string; expected: ParseResult; mustInclude: string[] }[] = JSON.parse(
  await readFile(new URL("./fixtures/queries.json", import.meta.url), "utf8"),
);

test("real query-to-products flow grounds fixtures and blocks every issue-bearing query", async () => {
  for (const fixture of fixtures) {
    const result = await searchQuery(fixture.query, catalog, parser);
    if (fixture.expected.issues.length) {
      assert.equal(result.status, "needs-clarification", fixture.query);
      assert.deepEqual(result.results, [], fixture.query);
    } else {
      assert.equal(result.status, "matched", fixture.query);
      for (const id of fixture.mustInclude) assert.ok(result.results.some(m => m.id === id), `${fixture.query}: missing ${id}`);
    }
  }
});
test("foreign-currency constraints give no matches; they never fall back to all products", async () => {
  const result = await searchQuery("jackets under €100", catalog, parser);
  assert.equal(result.status, "matched");
  assert.deepEqual(result.results, []);
});
test("blank, contradictory, and sold-out-only requests require clarification", async () => {
  for (const query of ["", "   ", "black blue jackets", "men's women's jackets", "size M size L pants", "sold-out jackets"]) {
    const result = await searchQuery(query, catalog, parser);
    assert.equal(result.status, "needs-clarification", query);
    assert.deepEqual(result.results, []);
  }
});
test("search composition accepts asynchronous backends and respects their issues", async () => {
  const result = await searchQuery("query", catalog, { async parse() {
    return { filters: {}, issues: [{ code: "unknown-term", phrase: "query" }] };
  } });
  assert.equal(result.status, "needs-clarification");
  assert.deepEqual(result.results, []);
});
test("filler-only searches are blocked before matching the whole catalogue",async()=>{
 for(const query of ['Please show me some.','Could you show me?','thanks!','some, any, a few']){
  const r=await searchQuery(query,catalog,parser);assert.equal(r.status,'needs-clarification',query);assert.deepEqual(r.results,[]);
 }
 const recognized=await searchQuery('Please show me some socks.',catalog,parser);assert.equal(recognized.status,'matched');
});
