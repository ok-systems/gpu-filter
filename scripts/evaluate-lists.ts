import { readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { parse } from "../packages/gpu-filter/src/index.ts";
const fixtures = JSON.parse(await readFile(new URL("../tests/fixtures/facet-list-queries.json", import.meta.url), "utf8")) as {query:string;shouldAccept:boolean;expectedFilters?:unknown}[];
const rows = await Promise.all(fixtures.map(async f => { const actual = await parse(f.query,{backend:"cpu"}); return {...f, actual:{status:actual.status,filters:actual.filters,diagnostics:actual.diagnostics}, exact:actual.status === "ok" && f.shouldAccept && isDeepStrictEqual(actual.filters,f.expectedFilters), wrong:actual.status === "ok" && (!f.shouldAccept || !isDeepStrictEqual(actual.filters,f.expectedFilters))}; }));
const report={suite:"Handwritten facet-list development queries; exact texts excluded from training, not a blind generalization study",total:rows.length,supported:rows.filter(r=>r.shouldAccept).length,exactAccepted:rows.filter(r=>r.exact).length,unsupportedBlocked:rows.filter(r=>!r.shouldAccept && r.actual.status!=="ok").length,incorrectAccepted:rows.filter(r=>r.wrong).length,failures:rows.filter(r=>r.shouldAccept&&!r.exact||r.wrong)};
if(process.argv.includes("--write")) await writeFile(new URL("../models/tiny-filter-v6.1/list-evaluation.json",import.meta.url),JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(report,null,2)); if(report.incorrectAccepted)process.exitCode=1;
