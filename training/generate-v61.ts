import {augmentV61} from "./dataset-v61.ts";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { labelsV2, vocabularyKey, templateSplits, styleSplit } from "./dataset-v2.ts";
import type { ProductRow } from "./dataset-v2.ts";
const root = new URL("../data/training/v6.1/", import.meta.url);
const corpus = await readFile(new URL("../data/vuori-catalogue/expanded/derived/training-products.jsonl", import.meta.url), "utf8");
const rows = corpus.trim().split("\n").map(line => JSON.parse(line) as ProductRow);
const base:Record<"train"|"validation"|"test", import("./dataset-v2.ts").GroundedExample[]>={train:[],validation:[],test:[]};
const baseManifest=JSON.parse(await readFile(new URL("../data/training/v5/manifest.json",import.meta.url),"utf8"));
for(const split of Object.keys(base) as (keyof typeof base)[]) {
  const content=await readFile(new URL(`../data/training/v5/generated/${split}.jsonl`,import.meta.url),"utf8");
  if(createHash("sha256").update(content).digest("hex")!==baseManifest.splits[split].sha256)throw Error(`Original v5 data hash mismatch: ${split}`);
  base[split]=content.trim().split("\n").map(line=>JSON.parse(line));
}
const data=augmentV61(base);
const seen = new Set<string>();
for (const split of Object.keys(data) as (keyof typeof data)[]) data[split] = data[split].filter(row => {
  const key = row.tokens.map(t => t.normalized).join(" ");
  if (row.unsupported && row.tokens.some(t=>t.normalized === "or")) return false;
  if (seen.has(key)) return false; seen.add(key); return true;
});
// Query hashes only: reserve evaluation text without exposing targets to generation.
const exclusionsText = await readFile(new URL("../training/evaluation-exclusions.json", import.meta.url), "utf8");
const exclusions = new Set<string>(JSON.parse(exclusionsText).queryHashes);
const excluded: Record<string, number> = {};
for (const split of Object.keys(data) as (keyof typeof data)[]) {
  const before = data[split].length;
  data[split] = data[split].filter(row => !exclusions.has(createHash("sha256").update(row.tokens.map(t => t.normalized).join(" ")).digest("hex")));
  excluded[split] = before - data[split].length;
}
await mkdir(new URL("generated/", root), { recursive: true });
const vocabulary = ["<pad>", "<unk>", "<number>", ...[...new Set(data.train.flatMap(row => row.tokens.map(t => vocabularyKey(t.normalized))))].filter(t => t !== "<number>").sort()];
const splits: Record<string, unknown> = {};
for (const [split, samples] of Object.entries(data)) {
  const content = samples.map(row => JSON.stringify(row)).join("\n") + "\n";
  await writeFile(new URL(`generated/${split}.jsonl`, root), content);
  splits[split] = { examples: samples.length, templates: templateSplits[split as keyof typeof templateSplits], styles: [...new Set(rows.filter(r => styleSplit(r.styleId) === split).map(r => r.styleId))].sort(), sha256: createHash("sha256").update(content).digest("hex") };
}
const contract = { version: 2, tokenizer: "gpu-filter-tokenizer-v1", offsets: "utf16", numericToken: "<number>", paddingId: 0, unknownId: 1, labels: labelsV2, vocabulary };
await writeFile(new URL("generated/contract.json", root), JSON.stringify(contract, null, 2) + "\n");
await writeFile(new URL("manifest.json", root), JSON.stringify({ version: 2, seed: 20261013, corpusSha256: createHash("sha256").update(corpus).digest("hex"), handwrittenTargetsUsed: false, baseDatasetManifestSha256: createHash("sha256").update(await readFile(new URL("../data/training/v5/manifest.json",import.meta.url))).digest("hex"), evaluationExclusionSha256: createHash("sha256").update(exclusionsText).digest("hex"), excludedEvaluationQueries: excluded, splitPolicy: "Disjoint source styles and template families; normalized queries deduplicated across splits and reserved evaluation text excluded by hash. Original v5 examples plus independently generated explicit price paraphrases/complementary two-sided bounds plus neutral for contexts; material-balanced sampling; vocabulary from training queries only.", splits, vocabularySize: vocabulary.length, labels: labelsV2 }, null, 2) + "\n");
await writeFile(new URL("samples.json", root), JSON.stringify(Object.fromEntries(Object.entries(data).map(([split, examples]) => [split, examples.slice(0, 3)])), null, 2) + "\n");
console.log(JSON.stringify({ train: data.train.length, validation: data.validation.length, test: data.test.length, vocabulary: vocabulary.length, labels: labelsV2.length }));
