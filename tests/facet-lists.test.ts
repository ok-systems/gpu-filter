import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {createRulesParser} from "../packages/parser-rules/src/index.ts";
import {parse} from "../packages/gpu-filter/src/index.ts";
import {matchCatalog} from "../packages/core/src/matcher.ts";
import {validateFilter} from "../packages/core/src/schema.ts";
import {adaptVuoriCatalogue} from "../packages/catalog-vuori/src/adapter.ts";
import {enrichVuoriCatalogue} from "../packages/catalog-vuori/src/enrichment.ts";
const fixtures = JSON.parse(readFileSync(new URL("./fixtures/facet-list-queries.json",import.meta.url),"utf8")) as {query:string;shouldAccept:boolean;expectedFilters?:unknown}[];
test("rules support variable facet lists and refuse ungrouped material or cross-facet logic",()=>{
 const parser=createRulesParser();
 for(const f of fixtures){const r=parser.parse(f.query);if(f.shouldAccept){assert.deepEqual(r.issues,[],f.query);assert.deepEqual(r.filters,f.expectedFilters,f.query);}else assert.ok(r.issues.length,f.query);}
});
test("color/category AND and OR are alternatives while material conjunction stays ALL",async()=>{
 const cases=[
  {query:'blue and pink or grey shorts and pants',expected:{colors:['blue','pink','grey'].map(value=>({kind:'group',value})),categories:['shorts','pants']}},
  {query:'cotton and wool tops and shirts',expected:{materials:['cotton','wool'],categories:['top','shirt']}},
  {query:'cotton or wool tops and shirts',expected:{materialsAny:['cotton','wool'],categories:['top','shirt']}},
 ];
 for(const c of cases)for(const backend of ['rules','cpu'] as const){const r=await parse(c.query,{backend});assert.equal(r.status,'ok',c.query+JSON.stringify(r.diagnostics));assert.deepEqual(r.filters,c.expected);for(const s of r.spans)assert.equal(c.query.slice(s.start,s.end),s.text);}
 for(const query of ['cotton and wool or linen pants','pink pants or blue shorts','red pants and grey or blue shorts','red and unknowncolor pants'])for(const backend of ['rules','cpu'] as const)assert.equal((await parse(query,{backend})).status,'needs-clarification',query);
});
test("learned facet lists preserve exact filters and diagnostic offsets",async()=>{
 for(const f of fixtures){const r=await parse(f.query,{backend:"cpu"});assert.equal(r.backend,"cpu");if(f.shouldAccept){assert.equal(r.status,"ok",f.query+JSON.stringify(r.diagnostics));assert.deepEqual(r.filters,f.expectedFilters,f.query);if(r.filters.materialsAny)assert.ok(r.spans.filter(s=>s.role==="material").every(s=>s.field==="materialsAny"));}else assert.equal(r.status,"needs-clarification",f.query);for(const s of r.spans)assert.equal(f.query.slice(s.start,s.end),s.text);}
});
test("material alternatives form a union; required materials remain an intersection on each colorway",()=>{
 const source=JSON.parse(readFileSync(new URL("../data/vuori-catalogue/expanded/products.json",import.meta.url),"utf8"));
 const tags=JSON.parse(readFileSync(new URL("../data/vuori-catalogue/expanded/derived/tags.json",import.meta.url),"utf8"));
 const catalog=enrichVuoriCatalogue(adaptVuoriCatalogue(source),tags);
 const keys=(f: Parameters<typeof matchCatalog>[1])=>new Set(matchCatalog(catalog,f).flatMap(p=>p.colorways.map(c=>c.id)));
 const any=keys({materialsAny:["cotton","wool"]});const expected=new Set([...keys({materials:["cotton"]}),...keys({materials:["wool"]})]);assert.deepEqual(any,expected);
 const all=keys({materials:["cotton","wool"]});assert.ok(all.size<any.size);
 for(const p of matchCatalog(catalog,{materials:["cotton"],materialsAny:["wool","linen"]}))for(const c of p.colorways)assert.ok(c.materials?.includes("cotton")&&c.materials.some(m=>m==="wool"||m==="linen"));
 assert.throws(()=>validateFilter({materialsAny:[]}),/nonempty/);assert.throws(()=>validateFilter({materialsAny:["magic"]}),/unsupported/);
});
test("rules have no separate list-item cap and preserve long-list token offsets",()=>{
 const colors=Array.from({length:40},(_,i)=>`Color${String.fromCharCode(65+Math.floor(i/26))}${String.fromCharCode(65+i%26)}`);
 const query=`${colors.join(", ")} pants`;const result=createRulesParser({namedColors:colors}).analyze(query);
 assert.deepEqual(result.issues,[]);assert.equal(result.filters.colors?.length,40);for(const t of result.tokens)assert.equal(query.slice(t.start,t.end),t.text);
});
test("learned lists extend beyond training list lengths within the input limit",async()=>{
 const {colorGroupAliases,categoryAliases,materialAliases}=await import('../packages/parser-rules/src/lexicon.ts');
 const cases=[
  {query:`${colorGroupAliases.map(([,a])=>a[0]).join(' or ')} pants`,expected:{colors:colorGroupAliases.map(([value])=>({kind:'group',value})),categories:['pants']}},
  {query:categoryAliases.map(([,a])=>a[0]).join(' or '),expected:{categories:categoryAliases.map(([v])=>v)}},
  {query:`${materialAliases.map(([,a])=>a[0]).join(' or ')} tops`,expected:{materialsAny:materialAliases.map(([v])=>v),categories:['top']}},
 ];
 for(const f of cases){const r=await parse(f.query,{backend:'cpu'});assert.equal(r.status,'ok',f.query+JSON.stringify(r.diagnostics));assert.deepEqual(r.filters,f.expected);}
});
