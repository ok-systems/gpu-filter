import {createHash} from "node:crypto";
import {tokenize} from "../../packages/tokenizer/src/index.ts";
import {validateFilter} from "../../packages/core/src/schema.ts";
import type {EcommerceFilter} from "../../packages/core/src/types.ts";
export interface Case {id:string; cohort:"contract"|"extension"|"clarify";theme:string;query:string;expectation:{action:"parse";filters:EcommerceFilter}|{action:"clarify"}}
export interface Suite {id:string;version:number;authorship:string;cases:Case[]}
export const sha = (value: string|Uint8Array) => createHash("sha256").update(value).digest("hex");
export const queryHash = (query:string) => sha(tokenize(query).map(t=>t.normalized).join(" "));
export function validateSuite(value:unknown):Suite {
 const suite=value as Suite;
 if(!suite||typeof suite.id!=="string"||!/^[-a-z0-9]+$/.test(suite.id)||!Number.isInteger(suite.version)||suite.version<1||!Array.isArray(suite.cases)||!suite.cases.length)throw Error("Expected a named, versioned suite with nonempty cases");
 const ids=new Set<string>(),queries=new Set<string>();
 for(const row of suite.cases){
  if(typeof row.id!=="string"||ids.has(row.id)||typeof row.query!=="string"||typeof row.theme!=="string"||!row.theme||!["contract","extension","clarify"].includes(row.cohort))throw Error("Invalid case metadata");
  ids.add(row.id);
  const hash=queryHash(row.query);
  // Empty/whitespace are distinct boundary inputs, even though their tokens coincide.
  if(row.query.trim()&&queries.has(hash))throw Error(`Duplicate normalized query: ${row.id}`);
  if(row.query.trim())queries.add(hash);
  if(row.expectation.action==="parse") {validateFilter(row.expectation.filters);if(row.cohort==="clarify"||!Object.keys(row.expectation.filters).length)throw Error(`Invalid parse target: ${row.id}`);}
  else if(row.expectation.action!=="clarify"||row.cohort!=="clarify")throw Error(`Invalid clarification target: ${row.id}`);
 }
 return suite;
}
