import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodePrice} from '../packages/parser-price/src/index.ts';
import {createRulesParser} from '../packages/parser-rules/src/index.ts';
import {tokenize} from '../packages/tokenizer/src/index.ts';
const decode=(q:string)=>decodePrice(tokenize(q).map(t=>t.normalized));
test('two-sided bounds preserve inclusivity and inherit explicit currency',()=>{
 assert.deepEqual(decode('over $57 but under $183'),{currency:'USD',min:{amountMinor:5700,inclusive:false},max:{amountMinor:18300,inclusive:false}});
 assert.deepEqual(decode('at most 183 EUR and at least 57'),{currency:'EUR',min:{amountMinor:5700,inclusive:true},max:{amountMinor:18300,inclusive:true}});
 assert.deepEqual(decode('from £57 to £183'),{currency:'GBP',min:{amountMinor:5700,inclusive:true},max:{amountMinor:18300,inclusive:true}});
 assert.equal(decode('over $57 but under $57'),undefined);
 assert.equal(decode('over $183 but under $57'),undefined);
 assert.equal(decode('over $57 but under €183'),undefined);
 assert.equal(decode('under $183 and under $57'),undefined);
});
test('prefix/suffix price wording does not introduce general OR or negation support',()=>{
 assert.deepEqual(decode('$57 or less'),{currency:'USD',max:{amountMinor:5700,inclusive:true}});
 assert.deepEqual(decode('costing less than 57 dollars'),{currency:'USD',max:{amountMinor:5700,inclusive:false}});
 assert.deepEqual(decode('priced at $57'),{currency:'USD',min:{amountMinor:5700,inclusive:true},max:{amountMinor:5700,inclusive:true}});
 assert.deepEqual(decode('no more than $57'),{currency:'USD',max:{amountMinor:5700,inclusive:true}});
 assert.equal(decode('under $57 or over $183'),undefined);
 assert.equal(decode('$57 or less than $183'),undefined);
 assert.equal(decode('no more than $57 not black'),undefined);
 assert.equal(decode('less than $57.999'),undefined);
 const rules=createRulesParser();assert.equal(rules.parse('coats no more than $57').issues.length,0);
 for(const q of ['coats no more than $57 not black','coats under $57 or over $183','coats no wool under $183'])assert.ok(rules.parse(q).issues.length,q);
});
test('parsed two-sided prices apply exact cent boundaries without currency conversion',async()=>{
 const {matchCatalog}=await import('../packages/core/src/matcher.ts');
 const catalog=[{id:'example',name:'Coat',brand:'Test',colorways:[{id:'grey',name:'Coat Grey',color:'Grey',colorGroups:['grey'],categories:['jacket'] as const,genders:[],features:[],image:null,variants:[5700,5701,18299,18300,18301].map(n=>({id:String(n),sku:null,size:'M',currency:'USD',priceMinor:n,available:true,url:'https://example.test/product'}))}]}];
 const input=JSON.parse(JSON.stringify(catalog));
 const rules=createRulesParser();const r=rules.parse('grey coats over $57 but at most $183');assert.deepEqual(r.issues,[]);
 assert.deepEqual(matchCatalog(input,r.filters)[0]!.colorways[0]!.variants.map(v=>v.priceMinor),[5701,18299,18300]);
 assert.deepEqual(matchCatalog(input,rules.parse('coats from €57 to €183').filters),[]);
});
test('currency codes adjacent to range dashes retain money boundaries and original offsets',()=>{
 const q='between 57.25 EUR–183.75 EUR';const tokens=tokenize(q);
 assert.deepEqual(tokens.map(t=>t.normalized),['between','57.25','eur','-','183.75','eur']);
 for(const t of tokens)assert.equal(q.slice(t.start,t.end),t.text);
 assert.deepEqual(decode(q),{currency:'EUR',min:{amountMinor:5725,inclusive:true},max:{amountMinor:18375,inclusive:true}});
 assert.equal(decode('under EUR-20'),undefined);
});
