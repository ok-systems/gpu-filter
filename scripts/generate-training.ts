import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { labels, generateDataset, templateSplits, vocabularyKey } from "../training/dataset.ts";

const root = new URL("../data/training/", import.meta.url);
const facets = JSON.parse(await readFile(new URL("../data/vuori-catalogue/facets.json", import.meta.url), "utf8")) as { colors: string[] };
const data = generateDataset(facets.colors);
await mkdir(new URL("generated/", root), { recursive: true });
const vocabulary = ["<pad>", "<unk>", "<number>", ...[...new Set(data.train.flatMap(row => row.tokens.map(t => vocabularyKey(t.normalized))))].filter(t => t !== "<number>").sort()];
const splits = {} as Record<string, unknown>;
for (const [split, rows] of Object.entries(data)) {
  const content = rows.map(row => JSON.stringify(row)).join("\n") + "\n";
  await writeFile(new URL(`generated/${split}.jsonl`, root), content);
  splits[split] = { examples: rows.length, tokens: rows.reduce((n, row) => n + row.tokens.length, 0), templates: templateSplits[split as keyof typeof templateSplits], sha256: createHash("sha256").update(content).digest("hex") };
}
const contract = { version: 1, tokenizer: "gpu-filter-tokenizer-v1", offsets: "utf16", numericToken: "<number>", paddingId: 0, unknownId: 1, labels, vocabulary };
await writeFile(new URL("generated/contract.json", root), JSON.stringify(contract, null, 2) + "\n");
const manifest = { version: 1, seed: 20261012, perTemplate: 800, source: "annotated synthetic phrases; shared aliases and snapshot color names", handwrittenEvaluationUsed: false, splits, vocabularySize: vocabulary.length, labels };
await writeFile(new URL("manifest.json", root), JSON.stringify(manifest, null, 2) + "\n");
await writeFile(new URL("samples.json", root), JSON.stringify(Object.fromEntries(Object.entries(data).map(([split, rows]) => [split, rows.slice(0, 2)])), null, 2) + "\n");
console.log(JSON.stringify(manifest, null, 2));
