import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annotate} from '../training/dataset.ts';
import {decodePrice} from '../packages/parser-price/src/index.ts';
import {augmentPrices} from '../training/augment-prices.ts';
import type {GroundedExample} from '../training/catalogue-dataset.ts';
test('generated price targets agree with strict value grammar without using it to label training',()=>{
 const rows:GroundedExample[]=Array.from({length:300},(_,i)=>({...annotate([{text:'blue',role:'color'},{text:'pants',role:'category'},{text:`under $${50+i}`,role:'price'}],'compact'),styleId:`fixture-style-${i}`,unsupported:false,expected:{categories:['pants'],colors:[{kind:'group',value:'blue'}],price:{currency:'USD',max:{amountMinor:(50+i)*100,inclusive:false}}}}));
 const data={train:rows,validation:[],test:[]};const a=augmentPrices(data);assert.deepEqual(a,augmentPrices(data));
 let checked=0;for(const row of a.train){if(rows.includes(row))continue;const priceTokens=row.tokens.filter(t=>t.label.endsWith('-price'));assert.deepEqual(decodePrice(priceTokens.map(t=>t.normalized)),row.expected.price,row.query);for(const t of row.tokens)assert.equal(row.query.slice(t.start,t.end),t.text);checked++;}
 assert.ok(checked>40);
});
