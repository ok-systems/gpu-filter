import {readFile,writeFile,readdir,access} from "node:fs/promises";
import {validateSuite,sha,queryHash} from "./suite.ts";
const root=new URL("../../",import.meta.url);
const suiteId=process.argv.find(a=>a.startsWith("--suite="))?.slice(8)??"shopping-v1";
if(!/^[a-z][a-z0-9-]*$/.test(suiteId))throw Error("Invalid suite name");
const suiteUrl=new URL(`./suites/${suiteId}.json`,import.meta.url),manifestUrl=new URL(`./suites/${suiteId}.manifest.json`,import.meta.url);
try{await access(manifestUrl);throw Error("Suite already frozen; author a new version rather than overwriting it");}catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;}
const content=await readFile(suiteUrl,"utf8"),suite=validateSuite(JSON.parse(content));
if(suite.id!==suiteId)throw Error("Suite ID does not match its file name");
const reserved=new Map(suite.cases.filter(c=>c.query.trim()).map(c=>[queryHash(c.query),c.id]));
const boundaryCases=suite.cases.filter(c=>!c.query.trim()).map(c=>c.id);
const files:string[]=["data/training/generated/train.jsonl","data/training/generated/validation.jsonl","data/training/generated/test.jsonl"];
for(const version of [2,3,4,5,6,"6.1"])for(const split of ["train","validation","test"])files.push(`data/training/v${version}/generated/${split}.jsonl`);
const overlaps:{id:string;file:string}[]=[],coverage: {file:string;sha256:string;rows:number}[]=[],unavailable:string[]=[];
for(const file of files){let text:string;try{text=await readFile(new URL(file,root),"utf8");}catch(error){if((error as NodeJS.ErrnoException).code!=="ENOENT")throw error;unavailable.push(file);continue;}
 const rows=text.trim().split("\n");for(const line of rows){const row=JSON.parse(line);const id=reserved.get(queryHash(row.query));if(id)overlaps.push({id,file});}coverage.push({file,sha256:sha(text),rows:rows.length});}
for(const file of (await readdir(new URL("tests/fixtures/",root))).filter(f=>f.endsWith(".json"))){const data=JSON.parse(await readFile(new URL(`tests/fixtures/${file}`,root),"utf8"));if(!Array.isArray(data))continue;for(const c of data){if(typeof c.query!=="string")continue;const id=reserved.get(queryHash(c.query));if(id)overlaps.push({id,file:`tests/fixtures/${file}`});}}
if(overlaps.length){console.log(JSON.stringify({overlaps},null,2));throw Error("Resolve exact-query overlaps before freezing or model evaluation");}
if(unavailable.length)throw Error(`Cannot verify independence: missing training data ${unavailable.join(", ")}`);
if(process.argv.includes("--audit-only")){console.log(JSON.stringify({suite:suite.id,exactOverlaps:0,files:coverage.length},null,2));process.exit(0);}
const modelVersion=process.argv.find(a=>a.startsWith("--model="))?.slice(8)??"4";
if(!/^[1-9][0-9]*(?:\.[0-9]+)?$/.test(modelVersion))throw Error("Invalid model directory version");
const model=JSON.parse(await readFile(new URL(`models/tiny-filter-v${modelVersion}/manifest.json`,root),"utf8"));
const manifest={suite:suite.id,version:suite.version,sha256:sha(content),frozenAt:new Date().toISOString(),cases:suite.cases.length,cohorts:Object.fromEntries(["contract","extension","clarify"].map(cohort=>[cohort,suite.cases.filter(c=>c.cohort===cohort).length])),baselineModel:{version:model.version,weightsSha256:model.weightsSha256},authorship:suite.authorship,policy:"Targets frozen before first inference. No tuning or training on this suite. Assistant-authored, not independently human-labeled or a real-user study. Exact query overlap audited; similar concepts/templates may occur in training.",overlapAudit:{coverage,priorDevelopmentFixtures:true,exactOverlaps:0,boundaryControls:{ids:boundaryCases,note:"Empty/whitespace inputs are intentional API controls, not independent language queries; empty input appears in v3 training."}}};
await writeFile(manifestUrl,JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
const exclusionUrl=new URL("training/evaluation-exclusions.json",root);const exclusions=JSON.parse(await readFile(exclusionUrl,"utf8"));exclusions.queryHashes=[...new Set([...exclusions.queryHashes,...reserved.keys()])].sort();await writeFile(exclusionUrl,JSON.stringify(exclusions,null,2)+"\n");
console.log(JSON.stringify({frozen:manifest.suite,cases:manifest.cases,cohorts:manifest.cohorts,sha256:manifest.sha256,exactOverlaps:0},null,2));
