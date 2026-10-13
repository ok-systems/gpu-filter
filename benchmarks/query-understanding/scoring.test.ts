import {suiteFile} from "./paths.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {canonical,grade,summarize} from "./scoring.ts";
import {validateSuite,sha} from "./suite.ts";
import type {Case} from "./suite.ts";
const parseCase:Case={id:"check",cohort:"contract",theme:"colors",query:"white or grey pants",expectation:{action:"parse",filters:{categories:["pants"],colors:[{kind:"group",value:"white"},{kind:"group",value:"grey"}]}}};
test("grading compares complete semantic filters without array order/default artifacts",()=>{
 assert.equal(grade(parseCase,{status:"ok",filters:{availableOnly:true,colors:[{kind:"group",value:"Grey"},{kind:"group",value:"white"},{kind:"group",value:"white"}],categories:["pants"]}}),"exact-parse");
 assert.equal(grade(parseCase,{status:"ok",filters:{categories:["pants"]}}),"wrong-accepted");
 assert.equal(grade(parseCase,{status:"ok",filters:{...parseCase.expectation.action==="parse"?parseCase.expectation.filters:{},availableOnly:false}}),"wrong-accepted");
 assert.deepEqual(canonical({materialsAny:["cotton","cotton"]}),canonical({materials:["cotton"]}));
 assert.notDeepEqual(canonical({materialsAny:["cotton","wool"]}),canonical({materials:["cotton","wool"]}));
});
test("partial filters, runtime failures and incorrectly accepted clarification are distinct",()=>{
 assert.equal(grade(parseCase,{status:"needs-clarification",filters:{categories:["pants"]}}),"unnecessary-rejection");
 const reject:Case={id:"check",cohort:"clarify",theme:"negation",query:"not black",expectation:{action:"clarify"}};
 assert.equal(grade(reject,{status:"unavailable",filters:{}}),"runtime-unavailable");
 assert.equal(grade(reject,{status:"ok",filters:{}}),"unsupported-accepted");
 assert.equal(grade(reject,{status:"needs-clarification",filters:{colors:[{kind:"group",value:"black"}]}}),"correct-clarification");
 assert.equal(summarize([{outcome:"exact-parse"},{outcome:"runtime-unavailable"}]).correctRate,.5);
 assert.equal(summarize([]).correctRate,null);
});
test("frozen suite integrity and targets remain valid without model inference",()=>{
 const text=readFileSync(new URL('./suites/shopping.json',import.meta.url),'utf8');
 const manifest=JSON.parse(readFileSync(new URL('./suites/shopping.manifest.json',import.meta.url),'utf8'));
 assert.equal(sha(text),manifest.sha256);const suite=validateSuite(JSON.parse(text));
 assert.equal(suite.cases.length,250);assert.equal(manifest.overlapAudit.exactOverlaps,0);
 const copy=structuredClone(suite);copy.cases[0]!.expectation={action:"parse",filters:{materials:["magic" as never]}};
 assert.throws(()=>validateSuite(copy),/unsupported/);
});
test("exact-colour supplement is frozen separately with valid targets",()=>{
 const text=readFileSync(new URL('./suites/catalog-colors.json',import.meta.url),'utf8');
 const manifest=JSON.parse(readFileSync(new URL('./suites/catalog-colors.manifest.json',import.meta.url),'utf8'));
 assert.equal(sha(text),manifest.sha256);const suite=validateSuite(JSON.parse(text));
 assert.equal(suite.cases.length,10);assert.equal(manifest.overlapAudit.exactOverlaps,0);
 assert.equal(manifest.baselineModel.weightsSha256,'dee959664bcf46064f0dd12c98f01d41c350500f0d0e8af89874d094d51e4896');
});
test('new phrasing targets are frozen separately before candidate inference',()=>{
 const text=readFileSync(new URL('./suites/phrasing.json',import.meta.url),'utf8');
 const manifest=JSON.parse(readFileSync(new URL('./suites/phrasing.manifest.json',import.meta.url),'utf8'));
 assert.equal(sha(text),manifest.sha256);assert.equal(validateSuite(JSON.parse(text)).cases.length,60);
 assert.equal(manifest.overlapAudit.exactOverlaps,0);assert.equal(manifest.baselineModel.version,'0.5.0');
});
test('price suites preserve separate first-candidate and corrected-model freeze records',()=>{
 for(const [id,version,count] of [['prices-v1','0.6.0',60],['prices-v2','0.6.1',30]] as const){
  const text=readFileSync(new URL(`./suites/${suiteFile(id)}.json`,import.meta.url),'utf8');const manifest=JSON.parse(readFileSync(new URL(`./suites/${suiteFile(id)}.manifest.json`,import.meta.url),'utf8'));
  assert.equal(sha(text),manifest.sha256);assert.equal(validateSuite(JSON.parse(text)).cases.length,count);assert.equal(manifest.baselineModel.version,version);assert.equal(manifest.overlapAudit.exactOverlaps,0);
 }
});
test('mixed-facet targets are frozen with the unchanged v6.1 model',()=>{
 const text=readFileSync(new URL('./suites/mixed-facets.json',import.meta.url),'utf8');
 const manifest=JSON.parse(readFileSync(new URL('./suites/mixed-facets.manifest.json',import.meta.url),'utf8'));
 assert.equal(sha(text),manifest.sha256);assert.equal(validateSuite(JSON.parse(text)).cases.length,14);
 assert.equal(manifest.baselineModel.version,'0.6.1');assert.equal(manifest.overlapAudit.exactOverlaps,0);
});
