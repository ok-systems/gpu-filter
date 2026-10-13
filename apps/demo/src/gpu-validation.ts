import { parse } from "gpu-filter";
import { loadCpuModel, loadWebGpuModel } from "../../../packages/gpu-filter/src/model-loader.ts";
import { createEncoder } from "../../../packages/model-shared/src/index.ts";
import { shader } from "../../../packages/model-webgpu/src/shader.ts";
import { colorGroupAliases, categoryAliases, materialAliases } from "../../../packages/parser-rules/src/lexicon.ts";
import type { ParseResult } from "../../../packages/core/src/types.ts";

interface Data {
  parity: { query: string; tokenIds: number[]; logits: number[][]; labelIds: number[] }[];
  queries: { id: string; query: string; expected: ParseResult }[];
  colors: string[];
  priceQueries: { id: string; query: string; shouldAccept: boolean; expectedFilters?: unknown }[];
  phrasingQueries: { id: string; query: string; shouldAccept: boolean; expectedFilters?: unknown }[];
  listQueries: { id: string; query: string; shouldAccept: boolean; expectedFilters?: unknown }[];
  conversationQueries: { id: string; query: string; shouldAccept: boolean; expectedFilters?: unknown }[];
  tagQueries: { id: string; query: string; shouldAccept: boolean; expectedFilters?: unknown }[];
}
const button = document.querySelector<HTMLButtonElement>("#run")!;
const status = document.querySelector<HTMLElement>("#status")!;
const reportElement = document.querySelector<HTMLElement>("#report")!;
const same = (a: unknown, b: unknown) => JSON.stringify(sort(a)) === JSON.stringify(sort(b));
function sort(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sort);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, sort(v)]));
  return value;
}
function require(condition: boolean, message: string): asserts condition { if (!condition) throw new Error(message); }

button.addEventListener("click", async () => {
  button.disabled = true; status.textContent = "Initializing the WebGPU adapter and compiling WGSL…";
  try {
    const response = await fetch("./validation-data.json");
    if (!response.ok) throw new Error(`Validation data failed (${response.status})`);
    const data = await response.json() as Data;
    const cpu = (await loadCpuModel()).model;
    const loaded = await loadWebGpuModel();
    const gpu = loaded.model;
    const checks: { name: string; passed: boolean }[] = [];
    let maxGpuCpuError = 0, maxGpuPytorchError = 0;
    const compare = (actual: Float32Array, expected: readonly number[], reference: "cpu" | "pytorch") => {
      require(actual.length === expected.length, "Wrong logit shape");
      for (let i = 0; i < actual.length; i++) {
        const error = Math.abs(actual[i]! - expected[i]!);
        require(Number.isFinite(actual[i]) && error <= 5e-5 + 1e-5 * Math.abs(expected[i]!), `Logit ${i} differs from ${reference}: ${actual[i]} vs ${expected[i]}`);
        if (reference === "cpu") maxGpuCpuError = Math.max(maxGpuCpuError, error);
        else maxGpuPytorchError = Math.max(maxGpuPytorchError, error);
      }
    };
    const check = async (name: string, work: () => Promise<void>) => { status.textContent = name; await work(); checks.push({ name, passed: true }); };
    await check("PyTorch fixture logits and label IDs", async () => {
      for (const fixture of data.parity) {
        compare(await gpu.forward(fixture.tokenIds), fixture.logits.flat(), "pytorch");
        const predictions = await gpu.predict(fixture.query);
        require(same(predictions.map(p => cpu.manifest.contract.labels.indexOf(p.label)), fixture.labelIds), "PyTorch label IDs differ");
      }
    });
    await check("CPU parity for short, Unicode, numeric, unknown and 128-token inputs", async () => {
      const encode = createEncoder(cpu.manifest);
      const cases = [[], ...["black", "size 32 pants", "water-resistant jackets", "t shirt", "3xl", "4-way stretch", "xyznew", "🛍 women’s leggings"].map(query => encode(query).ids), Array.from({ length: 128 }, (_, i) => i % 2 ? 2 : 10)];
      for (const ids of cases) compare(await gpu.forward(ids), [...cpu.forward(ids)], "cpu");
    });
    await check("Concurrent requests and queued-input isolation", async () => {
      const ids = data.parity.map(f => f.tokenIds);
      const results = await Promise.all(ids.map(input => gpu.forward(input)));
      results.forEach((result, i) => compare(result, [...cpu.forward(ids[i]!)], "cpu"));
      const mutable = [...ids[0]!], original = [...mutable];
      const pending = gpu.forward(mutable); mutable[0] = 0;
      compare(await pending, [...cpu.forward(original)], "cpu");
    });
    await check("Invalid token inputs are rejected and subsequent inference succeeds", async () => {
      for (const ids of [[0], [999999], Array(129).fill(2)]) {
        let rejected = false; try { await gpu.forward(ids); } catch { rejected = true; }
        require(rejected, "Invalid GPU input was accepted");
      }
      compare(await gpu.forward(data.parity[0]!.tokenIds), [...cpu.forward(data.parity[0]!.tokenIds)], "cpu");
    });
    let supportedExact = 0, unsupportedBlocked = 0, supportedBlocked = 0;
    await check("All 50 handwritten queries: complete GPU/CPU API parity", async () => {
      for (const fixture of data.queries) {
        const [actual, expectedCpu] = await Promise.all([parse(fixture.query, { backend: "webgpu", namedColors: data.colors }), parse(fixture.query, { backend: "cpu", namedColors: data.colors })]);
        require(actual.backend === "webgpu", `${fixture.id} did not use WebGPU`);
        require(same({ status: actual.status, filters: actual.filters, diagnostics: actual.diagnostics, spans: actual.spans },
          { status: expectedCpu.status, filters: expectedCpu.filters, diagnostics: expectedCpu.diagnostics, spans: expectedCpu.spans }), `${fixture.id} GPU/CPU parser disagreement`);
        if (fixture.expected.issues.length) { require(actual.status === "needs-clarification", "Unsupported request was accepted"); unsupportedBlocked++; }
        else if (actual.status === "ok") { require(same(actual.filters, fixture.expected.filters), "Accepted incorrect filters"); supportedExact++; }
        else supportedBlocked++;
      }
    });
    let tagExact = 0, tagBlocked = 0;
    await check("Gift/material development queries: CPU/GPU agreement and exact accepted filters", async () => {
      for (const fixture of data.tagQueries) {
        const [gpuResult, cpuResult] = await Promise.all([parse(fixture.query, { backend: "webgpu", namedColors: data.colors }), parse(fixture.query, { backend: "cpu", namedColors: data.colors })]);
        require(gpuResult.backend === "webgpu", "Tag query did not run on GPU");
        require(same({ status: gpuResult.status, filters: gpuResult.filters, diagnostics: gpuResult.diagnostics, spans: gpuResult.spans }, { status: cpuResult.status, filters: cpuResult.filters, diagnostics: cpuResult.diagnostics, spans: cpuResult.spans }), `Tag parser mismatch: ${fixture.query}`);
        if (gpuResult.status === "ok") { require(fixture.shouldAccept && same(gpuResult.filters, fixture.expectedFilters), `Wrong accepted tag filters: ${fixture.query}`); tagExact++; }
        else tagBlocked++;
      }
    });
    let conversationExact = 0, conversationBlocked = 0;
    await check("Conversational queries: color OR, connectors, typos and Boolean scope", async () => {
      for (const fixture of data.conversationQueries) {
        const [actual, reference] = await Promise.all([parse(fixture.query, {backend:"webgpu"}), parse(fixture.query, {backend:"cpu"})]);
        require(actual.backend === "webgpu", "Conversational query did not run on GPU");
        require(same({status:actual.status, filters:actual.filters, diagnostics:actual.diagnostics, spans:actual.spans}, {status:reference.status, filters:reference.filters, diagnostics:reference.diagnostics, spans:reference.spans}), `Conversational parity: ${fixture.query}`);
        if (fixture.shouldAccept) { require(actual.status === "ok" && same(actual.filters, fixture.expectedFilters), `Conversational coverage: ${fixture.query}`); conversationExact++; }
        else { require(actual.status === "needs-clarification", `Unsupported Boolean scope accepted: ${fixture.query}`); conversationBlocked++; }
      }
    });
    let listExact = 0, listBlocked = 0;
    await check("Variable facet lists: colors, categories, material ANY/ALL and Boolean scope", async () => {
      for (const fixture of data.listQueries) {
        const [actual, reference] = await Promise.all([parse(fixture.query, {backend:"webgpu"}), parse(fixture.query, {backend:"cpu"})]);
        require(actual.backend === "webgpu", "List query did not run on GPU");
        require(same({status:actual.status, filters:actual.filters, diagnostics:actual.diagnostics, spans:actual.spans}, {status:reference.status, filters:reference.filters, diagnostics:reference.diagnostics, spans:reference.spans}), `List parity: ${fixture.query}`);
        if (fixture.shouldAccept) { require(actual.status === "ok" && same(actual.filters, fixture.expectedFilters), `List coverage: ${fixture.query}`); listExact++; }
        else { require(actual.status === "needs-clarification", `Unsupported list scope accepted: ${fixture.query}`); listBlocked++; }
      }
    });
    await check("Lists beyond training lengths: all colors, categories and materials", async () => {
      const cases = [
        {query:`${colorGroupAliases.map(([,a])=>a[0]).join(" or ")} pants`,expected:{colors:colorGroupAliases.map(([value])=>({kind:"group",value})),categories:["pants"]}},
        {query:categoryAliases.map(([,a])=>a[0]).join(" or "),expected:{categories:categoryAliases.map(([v])=>v)}},
        {query:`${materialAliases.map(([,a])=>a[0]).join(" or ")} tops`,expected:{materialsAny:materialAliases.map(([v])=>v),categories:["top"]}},
      ];
      for (const fixture of cases) {
        const [actual, reference] = await Promise.all([parse(fixture.query,{backend:"webgpu"}),parse(fixture.query,{backend:"cpu"})]);
        require(actual.backend === "webgpu" && actual.status === "ok" && same(actual.filters,fixture.expected), "Long list failed exact filters");
        require(same({status:actual.status,filters:actual.filters,diagnostics:actual.diagnostics,spans:actual.spans},{status:reference.status,filters:reference.filters,diagnostics:reference.diagnostics,spans:reference.spans}), "Long list CPU/GPU disagreement");
      }
    });
    let phrasingExact = 0, phrasingBlocked = 0;
    await check("Frozen v5 phrasing queries: neutral words, punctuation, currency wording and rejection", async () => {
      for (const fixture of data.phrasingQueries) {
        const [actual, reference] = await Promise.all([parse(fixture.query,{backend:"webgpu"}),parse(fixture.query,{backend:"cpu"})]);
        require(actual.backend === "webgpu", "Phrasing query did not run on GPU");
        require(same({status:actual.status,filters:actual.filters,diagnostics:actual.diagnostics,spans:actual.spans},{status:reference.status,filters:reference.filters,diagnostics:reference.diagnostics,spans:reference.spans}), `Phrasing GPU/CPU disagreement: ${fixture.query}`);
        if (fixture.shouldAccept) {require(actual.status === "ok" && same(actual.filters,fixture.expectedFilters),`Phrasing filters: ${fixture.query}`); phrasingExact++;}
        else {require(actual.status === "needs-clarification", `Phrasing safety: ${fixture.query}`); phrasingBlocked++;}
      }
    });
    let priceExact = 0, priceBlocked = 0;
    await check("Price suites: two-sided bounds, paraphrases, packed ranges and guarded OR/negation", async () => {
      for (const fixture of data.priceQueries) {
        const [actual,reference]=await Promise.all([parse(fixture.query,{backend:"webgpu"}),parse(fixture.query,{backend:"cpu"})]);
        require(actual.backend === "webgpu", "Price query did not run on GPU");
        require(same({status:actual.status,filters:actual.filters,diagnostics:actual.diagnostics,spans:actual.spans},{status:reference.status,filters:reference.filters,diagnostics:reference.diagnostics,spans:reference.spans}), `Price GPU/CPU disagreement: ${fixture.query}`);
        if(fixture.shouldAccept){require(actual.status === "ok" && same(actual.filters,fixture.expectedFilters),`Price filters: ${fixture.query}`);priceExact++;}
        else{require(actual.status === "needs-clarification",`Unsafe price accepted: ${fixture.query}`);priceBlocked++;}
      }
    });
    await check("Empty/oversized queries are rejected before GPU initialization/inference", async () => {
      for (const query of ["", Array(129).fill("black").join(" ")]) {
        const result = await parse(query, { backend: "webgpu" });
        require(result.backend === null && result.model === null && result.status === "needs-clarification", "Rejected input claimed GPU inference");
      }
    });
    await check("Disposed runtime rejects inference; public loader recreates the device", async () => {
      gpu.dispose();
      let rejected = false; try { await gpu.forward([2]); } catch { rejected = true; }
      require(rejected, "Disposed runtime accepted inference");
      const replacement = await loadWebGpuModel();
      require(replacement.model !== gpu && replacement.model.usable, "Runtime was not recreated");
      const result = await parse("men’s black joggers under $120", { backend: "webgpu" });
      require(result.backend === "webgpu" && result.status === "ok", "Recovered public parser did not execute");
    });
    const shaderSha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(shader)))].map(v => v.toString(16).padStart(2, "0")).join("");
    const report = { passed: true, environment: navigator.userAgent, adapter: gpu.adapterInfo, shaderSha256,
      model: { id: cpu.manifest.id, version: cpu.manifest.version, weightsSha256: cpu.manifest.weightsSha256 },
      checks, maxGpuCpuAbsoluteLogitError: maxGpuCpuError, maxGpuPytorchAbsoluteLogitError: maxGpuPytorchError,
      handwritten: { total: data.queries.length, gpuCpuOutputMatches: data.queries.length, supportedAcceptedWithExactFilters: supportedExact, supportedBlocked, unsupportedBlocked, incorrectAccepted: 0 },
      giftMaterialQueries: { total: data.tagQueries.length, gpuCpuOutputMatches: data.tagQueries.length, acceptedWithExactFilters: tagExact, blocked: tagBlocked, incorrectAccepted: 0 },
      conversationalQueries: {total:data.conversationQueries.length, gpuCpuOutputMatches:data.conversationQueries.length, exactAccepted:conversationExact, unsupportedBlocked:conversationBlocked, incorrectAccepted:0},
      facetListQueries: {total:data.listQueries.length, gpuCpuOutputMatches:data.listQueries.length, exactAccepted:listExact, unsupportedBlocked:listBlocked, incorrectAccepted:0},
      extendedLists: {total:3, gpuCpuOutputMatches:3, allExact:true},
      phrasingQueries: {total:data.phrasingQueries.length,gpuCpuOutputMatches:data.phrasingQueries.length,exactAccepted:phrasingExact,unsupportedBlocked:phrasingBlocked,incorrectAccepted:0},
      priceQueries:{total:data.priceQueries.length,gpuCpuOutputMatches:data.priceQueries.length,exactAccepted:priceExact,unsupportedBlocked:priceBlocked,incorrectAccepted:0},
      limitations: ["Single browser/adapter validation; not a portability or performance benchmark.", "Synthetic training coverage gaps remain; GPU does not improve model accuracy.", "Device recreation tested with explicit disposal, not a real driver failure."],
    };
    reportElement.textContent = JSON.stringify(report, null, 2);
    status.textContent = `Passed ${checks.length} checks. GPU/CPU outputs agree on all ${data.queries.length + data.tagQueries.length + data.conversationQueries.length + data.listQueries.length + data.phrasingQueries.length + data.priceQueries.length} development queries.`;
  } catch (error) {
    status.textContent = "Validation did not pass.";
    reportElement.textContent = JSON.stringify({ passed: false, error: error instanceof Error ? error.message : String(error) }, null, 2);
  } finally { button.disabled = false; }
});
