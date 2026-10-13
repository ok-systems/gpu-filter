import {test} from 'node:test';
import assert from 'node:assert/strict';
import {annotate} from '../training/dataset.ts';
import {augmentV5} from '../training/dataset-v5.ts';
import type {GroundedExample} from '../training/dataset-v2.ts';
test('v5 augmentation preserves target money, BIO/UTF16 labels and origin split',()=>{
 const example:GroundedExample={...annotate([{text:'grey',role:'color'},{text:'pants',role:'category'},{text:'between €37.50 and €93',role:'price'}],'compact'),styleId:'fixture-style',expected:{categories:['pants'],colors:[{kind:'group',value:'grey'}],price:{currency:'EUR',min:{amountMinor:3750,inclusive:true},max:{amountMinor:9300,inclusive:true}}},unsupported:false};
 const input={train:[example],validation:[],test:[]};const a=augmentV5(input);assert.deepEqual(a,augmentV5(input));assert.equal(a.train.length,2);
 const augmented=a.train[1]!;assert.deepEqual(augmented.expected,example.expected);assert.equal(augmented.styleId,example.styleId);
 for(const t of augmented.tokens)assert.equal(augmented.query.slice(t.start,t.end),t.text);
 assert.equal(augmented.tokens.filter(t=>t.label.startsWith('B-price')).length,1);
 assert.ok(augmented.tokens.some(t=>['.','?','!'].includes(t.normalized)&&t.label==='O'));
 assert.ok(augmented.tokens.some(t=>['some','few','any','please'].includes(t.normalized)&&t.label==='O'));
});
