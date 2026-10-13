import {isDeepStrictEqual} from "node:util";
import {validateFilter} from "../../packages/core/src/schema.ts";
import type {EcommerceFilter} from "../../packages/core/src/types.ts";
import type {ParseOutput} from "../../packages/gpu-filter/src/index.ts";
import type {Case} from "./suite.ts";
export type Outcome="exact-parse"|"correct-clarification"|"unnecessary-rejection"|"wrong-accepted"|"unsupported-accepted"|"runtime-unavailable";
/** Compare filter semantics, independent of object/alternative ordering and defaults. */
export function canonical(value:EcommerceFilter):unknown {
 const copy=validateFilter(value) as unknown as Record<string,unknown>;
 if(copy.availableOnly===true)delete copy.availableOnly;
 for(const [key,value] of Object.entries(copy))if(Array.isArray(value)){
  const normalized=value.map(v=>key==="colors"?JSON.stringify({kind:v.kind,value:v.value.trim().toLowerCase()}):key==="sizes"?v.trim().toUpperCase():v);
  copy[key]=[...new Set(normalized)].sort();
 }
 if(copy.materialsAny && (copy.materialsAny as string[]).length===1){copy.materials=[...new Set([...(copy.materials as string[]??[]),...(copy.materialsAny as string[])])].sort();delete copy.materialsAny;}
 return Object.fromEntries(Object.entries(copy).sort(([a],[b])=>a.localeCompare(b)));
}
export function grade(row:Case,result:Pick<ParseOutput,"status"|"filters">):Outcome {
 if(result.status==="unavailable")return "runtime-unavailable";
 if(row.expectation.action==="clarify")return result.status==="needs-clarification"?"correct-clarification":"unsupported-accepted";
 if(result.status!=="ok")return "unnecessary-rejection";
 return isDeepStrictEqual(canonical(result.filters),canonical(row.expectation.filters))?"exact-parse":"wrong-accepted";
}
export function summarize(rows:{outcome:Outcome}[]){
 const count=(outcome:Outcome)=>rows.filter(r=>r.outcome===outcome).length;
 const correct=count("exact-parse")+count("correct-clarification");
 return {total:rows.length,correct,correctRate:rows.length?correct/rows.length:null,exactParses:count("exact-parse"),correctClarifications:count("correct-clarification"),unnecessaryRejections:count("unnecessary-rejection"),wrongAccepted:count("wrong-accepted"),unsupportedAccepted:count("unsupported-accepted"),runtimeUnavailable:count("runtime-unavailable")};
}
