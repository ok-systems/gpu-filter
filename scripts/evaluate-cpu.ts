import { readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { parse } from "../packages/gpu-filter/src/index.ts";
import type { ParseResult } from "../packages/core/src/types.ts";
import { loadCpuModel } from "../packages/gpu-filter/src/model-loader.ts";

const facets = JSON.parse(await readFile(new URL("../data/vuori-catalogue/facets.json", import.meta.url), "utf8"));
const fixtures: { id: string; query: string; expected: ParseResult }[] = JSON.parse(await readFile(new URL("../tests/fixtures/queries.json", import.meta.url), "utf8"));
const rows = [];
for (const fixture of fixtures) {
  const actual = await parse(fixture.query, { backend: "cpu", namedColors: facets.colors });
  if (actual.backend !== "cpu") throw new Error(`CPU did not execute for ${fixture.id}: ${JSON.stringify(actual.diagnostics)}`);
  const expectedAccepted = fixture.expected.issues.length === 0;
  const filterMatch = isDeepStrictEqual(actual.filters, fixture.expected.filters);
  const codes = actual.diagnostics.filter(d => d.severity === "error").map(d => d.code);
  const issueCodesMatch = isDeepStrictEqual(codes, fixture.expected.issues.map(i => i.code));
  rows.push({ id: fixture.id, query: fixture.query, expectedAccepted, status: actual.status, filterMatch, issueCodesMatch,
    expected: fixture.expected, actual: { filters: actual.filters, diagnosticCodes: codes } });
}
const loaded = await loadCpuModel();
const parity = JSON.parse(await readFile(new URL("../models/tiny-filter-v6.1/parity.json", import.meta.url), "utf8")) as { tokenIds: number[]; logits: number[][] }[];
let maxAbsoluteLogitError = 0;
for (const fixture of parity) {
  const actual = loaded.model.forward(fixture.tokenIds);
  fixture.logits.flat().forEach((value, i) => { maxAbsoluteLogitError = Math.max(maxAbsoluteLogitError, Math.abs(actual[i]! - value)); });
}
const supported = rows.filter(row => row.expectedAccepted);
const unsupported = rows.filter(row => !row.expectedAccepted);
const wrongAccepted = supported.filter(row => row.status === "ok" && !row.filterMatch);
const unsafeAccepted = unsupported.filter(row => row.status === "ok");
const report = {
  suite: "50 handwritten development queries; excluded from training; decoder validation suite, not a blind generalization claim",
  model: { id: loaded.model.manifest.id, version: loaded.model.manifest.version, weightsSha256: loaded.model.manifest.weightsSha256 },
  confidenceThreshold: .8,
  total: rows.length, supported: supported.length, unsupported: unsupported.length,
  supportedAcceptedWithExactFilters: supported.filter(row => row.status === "ok" && row.filterMatch).length,
  supportedBlocked: supported.filter(row => row.status !== "ok").length,
  supportedWrongAccepted: wrongAccepted.length,
  unsupportedBlocked: unsupported.filter(row => row.status !== "ok").length,
  unsupportedAccepted: unsafeAccepted.length,
  exactFiltersAndDiagnosticCodes: rows.filter(row => row.filterMatch && row.issueCodesMatch).length,
  maxAbsoluteLogitError,
  limitations: ["Confidence threshold is a conservative heuristic; model probabilities are not calibrated.",
    "Some rules-supported expressions were absent from model training and are rejected.",
    "Deterministic guards reject unsupported logic and resolve only predicted semantic spans; no rules parser fallback.",
    "Rejection spans/codes can differ from the rules baseline, particularly unknown terms and unsupported clause scope."],
  failures: rows.filter(row => !row.filterMatch || !row.issueCodesMatch),
};
if (process.argv.includes("--write")) await writeFile(new URL("../models/tiny-filter-v6.1/cpu-evaluation.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (wrongAccepted.length || unsafeAccepted.length) process.exitCode = 1;
