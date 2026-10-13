import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRulesParser} from '../packages/parser-rules/src/index.ts';
import {parse} from '../packages/gpu-filter/src/index.ts';
import {matchCatalog} from '../packages/core/src/matcher.ts';
import {adaptVuoriCatalogue} from '../packages/catalog-vuori/src/adapter.ts';
const queries=JSON.parse(readFileSync(new URL('./fixtures/conversational-queries.json',import.meta.url),'utf8')) as {query:string;shouldAccept:boolean;expectedFilters?:unknown}[];
test('conversational rules preserve OR colors, AND constraints, and reject ambiguous grouping',()=>{
 const parser=createRulesParser();
 for(const f of queries){const result=parser.parse(f.query);if(f.shouldAccept){assert.deepEqual(result.issues,[],f.query);assert.deepEqual(result.filters,f.expectedFilters,f.query);}else assert.ok(result.issues.length,f.query);}
});
test('learned conversational parsing accepts exact filters and blocks unsupported Boolean scope',async()=>{
 for(const f of queries){const result=await parse(f.query,{backend:'cpu'});assert.equal(result.backend,'cpu');if(f.shouldAccept){assert.equal(result.status,'ok',f.query+JSON.stringify(result.diagnostics));assert.deepEqual(result.filters,f.expectedFilters,f.query);}else assert.equal(result.status,'needs-clarification',f.query);}
});
test('color alternatives and socks price constraints apply to matching variants',()=>{
 const catalog=adaptVuoriCatalogue(JSON.parse(readFileSync(new URL('../data/vuori-catalogue/expanded/products.json',import.meta.url),'utf8')));
 const pants=matchCatalog(catalog,{categories:['pants'],colors:[{kind:'group',value:'white'},{kind:'group',value:'grey'}]});assert.ok(pants.length);
 for(const p of pants)for(const c of p.colorways){assert.ok(!c.categories.includes('shorts'));assert.ok(c.categories.includes('pants'));assert.ok(c.colorGroups.some(g=>['white','grey'].includes(g.toLowerCase())));}
 const socks=matchCatalog(catalog,{categories:['socks'],colors:[{kind:'group',value:'white'}],price:{currency:'USD',max:{amountMinor:5000,inclusive:false}}});assert.ok(socks.length);
 for(const p of socks)for(const c of p.colorways){assert.ok(c.categories.includes('socks'));assert.ok(c.colorGroups.some(g=>g.toLowerCase()==='white'));for(const v of c.variants)assert.ok(v.currency==='USD'&&v.priceMinor<5000&&v.available);}
});
