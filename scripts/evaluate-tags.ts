import { readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { parse } from "../packages/gpu-filter/src/index.ts";
const fixtures = JSON.parse(await readFile(new URL("../tests/fixtures/gift-material-queries.json", import.meta.url), "utf8")) as { id: string; query: string; shouldAccept: boolean; expectedFilters?: unknown }[];
const rows = [];
for (const fixture of fixtures) {
  const actual = await parse(fixture.query, { backend: "cpu" });
  if (actual.backend !== "cpu") throw new Error("CPU did not run");
  rows.push({ ...fixture, actual: { status: actual.status, filters: actual.filters, diagnostics: actual.diagnostics }, exactAccepted: fixture.shouldAccept && actual.status === "ok" && isDeepStrictEqual(actual.filters, fixture.expectedFilters), incorrectAccepted: actual.status === "ok" && (!fixture.shouldAccept || !isDeepStrictEqual(actual.filters, fixture.expectedFilters)) });
}
const report = { suite: "Handwritten gift/material development suite, excluded from training; not a blind generalization study", total: rows.length, supported: rows.filter(r => r.shouldAccept).length,
  supportedExactAccepted: rows.filter(r => r.exactAccepted).length, unsupportedBlocked: rows.filter(r => !r.shouldAccept && r.actual.status !== "ok").length,
  incorrectAccepted: rows.filter(r => r.incorrectAccepted).length, failures: rows.filter(r => r.shouldAccept && !r.exactAccepted || r.incorrectAccepted) };
if (process.argv.includes("--write")) await writeFile(new URL("../models/tiny-filter-v6.1/tag-evaluation.json", import.meta.url), JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2)); if (report.incorrectAccepted) process.exitCode = 1;
