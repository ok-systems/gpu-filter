import {readFile,writeFile,mkdir} from "node:fs/promises";
import {isDeepStrictEqual} from "node:util";
import type {ParseOutput} from "../../packages/gpu-filter/src/index.ts";
import type {Case} from "./suite.ts";
import type {Outcome} from "./scoring.ts";
import {parse} from "../../packages/gpu-filter/src/index.ts";
import {loadCpuModel} from "../../packages/gpu-filter/src/model-loader.ts";
import {adaptVuoriCatalogue} from "../../packages/catalog-vuori/src/adapter.ts";
import {enrichVuoriCatalogue} from "../../packages/catalog-vuori/src/enrichment.ts";
import {matchCatalog} from "../../packages/core/src/matcher.ts";
import {tokenize} from "../../packages/tokenizer/src/index.ts";
import {createEncoder} from "../../packages/model-shared/src/index.ts";
import {validateSuite,sha} from "./suite.ts";
import {grade,summarize} from "./scoring.ts";
const root=new URL("../../",import.meta.url);
const suiteId=process.argv.find(a=>a.startsWith("--suite="))?.slice(8)??"shopping-v1";
if(!/^[a-z][a-z0-9-]*$/.test(suiteId))throw Error("Invalid suite name");
const suiteText=await readFile(new URL(`./suites/${suiteId}.json`,import.meta.url),"utf8");
const suite=validateSuite(JSON.parse(suiteText));
if(suite.id!==suiteId)throw Error("Suite ID does not match its file name");
const frozen=JSON.parse(await readFile(new URL(`./suites/${suiteId}.manifest.json`,import.meta.url),"utf8"));
if(sha(suiteText)!==frozen.sha256)throw Error("Frozen suite changed; refuse evaluation");
const loaded=await loadCpuModel();
const candidate=process.argv.find(a=>a.startsWith("--candidate="))?.slice(12);
if(candidate && candidate!==loaded.model.manifest.version)throw Error("Candidate version does not match the active model");
if(!candidate && loaded.model.manifest.weightsSha256!==frozen.baselineModel.weightsSha256)throw Error("Baseline weights changed; pass --candidate=<active-version> for explicit regression evaluation");
const evaluationKind=candidate?"regression informed by previous benchmark findings":"prospective frozen evaluation";
const resultVersion=loaded.model.manifest.version;
const [,minor,patch]=resultVersion.split(".");
const modelDirectory=`models/tiny-filter-v${minor}${patch!=="0"?"."+patch:""}/`;
const sourceText=await readFile(new URL("data/vuori-catalogue/expanded/products.json",root),"utf8"),tagsText=await readFile(new URL("data/vuori-catalogue/expanded/derived/tags.json",root),"utf8");
const catalog=enrichVuoriCatalogue(adaptVuoriCatalogue(JSON.parse(sourceText)),JSON.parse(tagsText));
const namedColors=[...new Set(catalog.flatMap(p=>p.colorways.map(c=>c.color)))];
const variantKeys=(filters:Parameters<typeof matchCatalog>[1])=>new Set(matchCatalog(catalog,filters).flatMap(p=>p.colorways.flatMap(c=>c.variants.map(v=>`${p.id}/${c.id}/${v.id}`))));
const encode=createEncoder(loaded.model.manifest);
interface ScoredResult {
 backend:"cpu"|"rules";actualBackend:ParseOutput["backend"];status:ParseOutput["status"];outcome:Outcome;
 filters:ParseOutput["filters"];diagnostics:ParseOutput["diagnostics"];spans:ParseOutput["spans"];matchingVariants:number|null;
 catalogComparison:{expectedVariants:number;exactVariantSet:boolean;falsePositiveVariants:number|null;missedVariants:number}|null;
}
interface EvaluatedCase extends Case {unknownModelTokens:string[];modelPreflightControl:boolean;results:ScoredResult[]}
const rows:EvaluatedCase[]=[];
for(const row of suite.cases){
 const outputs=await Promise.all([parse(row.query,{backend:"cpu",namedColors}),parse(row.query,{backend:"rules",namedColors})]);
 const expectedKeys=row.expectation.action==="parse"?variantKeys(row.expectation.filters):null;
 const score:ScoredResult[]=outputs.map((result,i)=>{
  const outcome=grade(row,result);
  const actualKeys=result.status==="ok"?variantKeys(result.filters):null;
  const intersection=expectedKeys&&actualKeys?[...actualKeys].filter(k=>expectedKeys.has(k)).length:null;
  return {backend:i===0?"cpu":"rules",actualBackend:result.backend,status:result.status,outcome,filters:result.filters,diagnostics:result.diagnostics,spans:result.spans,matchingVariants:actualKeys?.size??null,catalogComparison:expectedKeys?{expectedVariants:expectedKeys.size,exactVariantSet:actualKeys?isDeepStrictEqual(expectedKeys,actualKeys):false,falsePositiveVariants:actualKeys&&intersection!==null?actualKeys.size-intersection:null,missedVariants:actualKeys&&intersection!==null?expectedKeys.size-intersection:expectedKeys.size}:null};
 });
 const preflight = row.query.length > 8192 || tokenize(row.query).length > 128 || !row.query.trim();
 const encoded=preflight?null:encode(row.query);
 const unknownTokens=encoded?[...new Set(encoded.tokens.filter((t,i)=>encoded.ids[i]===1).map(t=>t.normalized))]:[];
 rows.push({...row,unknownModelTokens:unknownTokens,modelPreflightControl:preflight,results:score});
}
const grouped=(backend:string,key:"cohort"|"theme"):Record<string,ReturnType<typeof summarize>>=>Object.fromEntries([...new Set(rows.map(r=>r[key]))].map(group=>[group,summarize(rows.filter(r=>r[key]===group).map(r=>r.results.find(r=>r.backend===backend)!))]));
const provenanceFiles=["packages/parser-model/src/index.ts","packages/parser-price/src/index.ts","packages/parser-rules/src/index.ts","packages/parser-rules/src/facet-lists.ts","packages/parser-rules/src/lexicon.ts","packages/tokenizer/src/index.ts","packages/core/src/matcher.ts","packages/core/src/schema.ts","packages/core/src/types.ts","packages/gpu-filter/src/index.ts","packages/model-cpu/src/index.ts","packages/model-shared/src/index.ts","packages/catalog-vuori/src/adapter.ts","packages/catalog-vuori/src/enrichment.ts","benchmarks/query-understanding/scoring.ts","benchmarks/query-understanding/run.ts"];
const sourceHashes=Object.fromEntries(await Promise.all(provenanceFiles.map(async file=>[file,sha(await readFile(new URL(file,root)))])));
const report={suite:suite.id,evaluationKind,evaluatedAt:new Date().toISOString(),suiteSha256:frozen.sha256,model:{version:loaded.model.manifest.version,weightsSha256:loaded.model.manifest.weightsSha256,manifestSha256:sha(await readFile(new URL(`${modelDirectory}manifest.json`,root)))},catalog:{sourceSha256:sha(sourceText),tagsSha256:sha(tagsText),styles:catalog.length},sourceHashes,environment:{node:process.version,platform:process.platform,arch:process.arch},semantics:"Complete canonical filter accuracy; array order/dedup and default availableOnly=true are immaterial. Clarification statuses with partial filters never apply products. Runtime failures do not count as successful rejection. Exact match sets use the fixed catalogue and matching variants only.",limitations:["Assistant-authored prospective targets, not human-independent labels or real-user traffic.","Suites whose findings informed this candidate are regression checks, not independent accuracy measurements.","Exact nonempty queries absent from the generated splits and prior fixtures recorded by each freeze audit; thematic/template overlap can remain.","Empty/whitespace are reused API boundary controls, not independent language queries.","Learned-only oversized input controls are scored separately by modelPreflightControl; rules have no equivalent length cap, so their acceptance on these rows is not a semantic safety failure.","CPU/rules quality comparison only; this is not a WebGPU performance or portability benchmark.","Catalogue match sets are derived from manually authored filters and the shared matcher, not independent human product relevance judgments."],summary:Object.fromEntries(["cpu","rules"].map(backend=>[backend,{...summarize(rows.map(row=>row.results.find(r=>r.backend===backend)!)),byCohort:grouped(backend,"cohort"),byTheme:grouped(backend,"theme")}])),rows};
const output=new URL(`./results/${suiteId}-v${resultVersion}/`,import.meta.url);await mkdir(output,{recursive:true});
await writeFile(new URL("report.json",output),JSON.stringify(report,null,2)+"\n");
const table=(backend:string)=>Object.entries(grouped(backend,"cohort")).map(([name,s])=>`| ${backend} | ${name} | ${s.total} | ${s.exactParses} | ${s.correctClarifications} | ${s.unnecessaryRejections} | ${s.wrongAccepted+s.unsupportedAccepted} |`).join("\n");
const failures=rows.filter(r=>!["exact-parse","correct-clarification"].includes(r.results[0]!.outcome));
const markdown=`# Frozen shopping query evaluation\n\nModel ${report.model.version}; suite ${suite.id}. Targets were frozen before inference; use: ${evaluationKind}.\n\n| Backend | Cohort | Cases | Exact parses | Correct clarifications | Rejections of parseable intent | Incorrect accepted |\n| --- | --- | ---: | ---: | ---: | ---: | ---: |\n${table("cpu")}\n${table("rules")}\n\n## Learned model failures\n\n${failures.map(r=>`- **${r.id} / ${r.theme} / ${r.results[0]!.outcome}**: ${r.query.length>250?r.query.slice(0,250)+"…":r.query}\n  - Diagnostics: ${r.results[0]!.diagnostics.map(d=>d.code).join(", ")||"none"}; unknown tokens: ${r.unknownModelTokens.map(t=>t.length>60?t.slice(0,60)+"…":t).join(", ")||"none"}.`).join("\n")}\n\n## Limits\n\n${report.limitations.map(s=>`- ${s}`).join("\n")}\n\nFull expected/actual filters, spans, match counts and source hashes: report.json.\n`;
await writeFile(new URL("summary.md",output),markdown);
console.log(JSON.stringify({suite:report.suite,model:report.model.version,summary:report.summary,results:`benchmarks/query-understanding/results/${suiteId}-v${resultVersion}/`},null,2));
// A benchmark records misses without making npm tests depend on model quality.
// Opt-in gate for automation that must reject incorrect accepted answers.
if(process.argv.includes("--gate-acceptance")&&(report.summary.cpu!.wrongAccepted||report.summary.cpu!.unsupportedAccepted||report.summary.cpu!.runtimeUnavailable))process.exitCode=1;
