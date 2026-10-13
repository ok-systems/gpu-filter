// Regenerates the frozen training corpus from the captured catalogue plus the
// recorded augmentation stages. Every stage is checked against the hashes in
// lineage.json, so a successful run is a byte-identical reproduction — any
// drift in sources or generators fails loudly instead of silently replacing
// the recorded corpus.
//
// Usage:
//   node training/generate.ts            regenerate data/training/generated/
//   node training/generate.ts --verify   reproduce and check, without writing
//   node training/generate.ts --fresh    generate from current inputs with new provenance
//   node training/generate.ts --fresh --dry-run   validate new data without writing

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  generateCatalogueDataset,
  catalogueLabels,
  vocabularyKey,
} from "./catalogue-dataset.ts";
import type { ProductRow, GroundedExample } from "./catalogue-dataset.ts";
import { templateSplits } from "./dataset.ts";
import type { Split } from "./dataset.ts";
import { styleSplit } from "./catalogue-dataset.ts";
import { augmentPhrasing } from "./augment-phrasing.ts";
import { augmentContext } from "./augment-context.ts";

type Dataset = Record<Split, GroundedExample[]>;

const fresh = process.argv.includes("--fresh");
const verifyOnly = process.argv.includes("--verify");
const dryRun = process.argv.includes("--dry-run");
const allowed = new Set(["--fresh", "--verify", "--dry-run"]);
for (const flag of process.argv.slice(2))
  if (!allowed.has(flag) && !flag.startsWith("--output-dir="))
    throw Error(`Unknown option: ${flag}`);

if (dryRun && verifyOnly) throw Error("Choose either --dry-run or --verify");

const outputDirectory = process.argv
  .find((flag) => flag.startsWith("--output-dir="))
  ?.slice("--output-dir=".length);
if (outputDirectory === "") throw Error("--output-dir requires a directory");

const outputRoot = outputDirectory
  ? pathToFileURL(resolve(outputDirectory) + "/")
  : new URL("../data/training/", import.meta.url);
const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");
const readJson = async (url: URL) => JSON.parse(await readFile(url, "utf8"));
const splitsOf = (data: Dataset) => Object.keys(data) as Split[];
const toJsonl = (rows: GroundedExample[]) =>
  rows.map((row) => JSON.stringify(row)).join("\n") + "\n";

// --- Load sources and provenance records ---------------------------------

const corpus = await readFile(
  new URL(
    "../data/vuori-catalogue/expanded/derived/training-products.jsonl",
    import.meta.url,
  ),
  "utf8",
);
const products: ProductRow[] = corpus
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));

const lineage = await readJson(new URL("./lineage.json", import.meta.url));
if (!fresh && sha256(corpus) !== lineage["v6.1"].corpusSha256) {
  throw Error(
    "Catalogue differs from the recorded training source. Use npm run generate:training -- --fresh to generate a new dataset; --verify requires the original source.",
  );
}

// Read only reserved hashes, never benchmark targets or parser predictions.
const exclusionsText = await readFile(
  new URL("./evaluation-exclusions.json", import.meta.url),
  "utf8",
);
const reservedQueryHashes = new Set<string>(
  JSON.parse(exclusionsText).queryHashes,
);

// --- Stage helpers --------------------------------------------------------

/** Drops malformed "or" negatives, duplicate queries, and reserved query hashes. */
function clean(data: Dataset, reserved: Set<string>): Dataset {
  const seen = new Set<string>();
  for (const split of splitsOf(data)) {
    data[split] = data[split].filter((row) => {
      const query = row.tokens.map((t) => t.normalized).join(" ");
      if (row.unsupported && row.tokens.some((t) => t.normalized === "or"))
        return false;
      if (seen.has(query)) return false;
      seen.add(query);
      return !reserved.has(sha256(query));
    });
  }
  return data;
}

/** Confirms every split matches the hash recorded for this lineage stage. */
function verify(data: Dataset, stage: string): void {
  for (const split of splitsOf(data)) {
    if (sha256(toJsonl(data[split])) !== lineage[stage].splits[split].sha256) {
      throw Error(
        `Training lineage mismatch: ${stage}/${split}; refusing to replace the recorded corpus`,
      );
    }
  }
}

// --- Rebuild the dataset, stage by stage ----------------------------------

// Preserve source call order: the original adapter exposes mutable fallback lists.
const lists = generateCatalogueDataset(products, 2400, true, true);
const conversational = generateCatalogueDataset(products, 1200, true);
const compact = generateCatalogueDataset(products);

// v4: the three generator passes merged, minus the base exclusions.
const merged = Object.fromEntries(
  splitsOf(lists).map((split) => [
    split,
    [...compact[split], ...conversational[split], ...lists[split]],
  ]),
) as Dataset;
let data = clean(
  merged,
  fresh ? reservedQueryHashes : new Set(lineage.baseExclusionHashes),
);
if (!fresh) verify(data, "v4");

// v5: phrasing augmentation.
data = clean(
  augmentPhrasing(data),
  fresh ? reservedQueryHashes : new Set(lineage.phrasingExclusionHashes),
);
if (!fresh) verify(data, "v5");

// v6.1: context augmentation, filtered against the reserved evaluation hashes.
data = clean(augmentContext(data), reservedQueryHashes);
if (!fresh) verify(data, "v6.1");

// --- Derive the tokenizer/model contract ----------------------------------

const trainTokens = new Set(
  data.train.flatMap((row) =>
    row.tokens.map((t) => vocabularyKey(t.normalized)),
  ),
);
trainTokens.delete("<number>"); // numerics map to the reserved <number> entry
const vocabulary = ["<pad>", "<unk>", "<number>", ...[...trainTokens].sort()];

const contract = {
  version: 2,
  tokenizer: "gpu-filter-tokenizer-v1",
  offsets: "utf16",
  numericToken: "<number>",
  paddingId: 0,
  unknownId: 1,
  labels: catalogueLabels,
  vocabulary,
};

// --- Validate the new dataset and record its actual provenance ------------

const seenQueries = new Set<string>();
const seenStyles = new Map<string, Split>();

for (const split of splitsOf(data)) {
  if (!data[split].length) throw Error(`Empty training split: ${split}`);
  for (const row of data[split]) {
    const query = row.tokens.map((token) => token.normalized).join(" ");
    if (seenQueries.has(query) || reservedQueryHashes.has(sha256(query)))
      throw Error("Duplicate or reserved evaluation query in training");
    seenQueries.add(query);
    const previousSplit = seenStyles.get(row.styleId);
    if (previousSplit && previousSplit !== split)
      throw Error("Source style overlaps training splits");
    seenStyles.set(row.styleId, split);
    if (
      styleSplit(row.styleId) !== split ||
      !(templateSplits[split] as readonly string[]).includes(row.template)
    )
      throw Error("Source style/template assigned to the wrong split");
    for (const token of row.tokens) {
      if (
        !catalogueLabels.includes(token.label) ||
        row.query.slice(token.start, token.end) !== token.text
      )
        throw Error("Invalid training annotation");
    }
  }
}

const splitRecords = Object.fromEntries(
  splitsOf(data).map((split) => [
    split,
    {
      examples: data[split].length,
      templates: templateSplits[split],
      styles: [
        ...new Set(
          products
            .filter((row) => styleSplit(row.styleId) === split)
            .map((row) => row.styleId),
        ),
      ].sort(),
      sha256: sha256(toJsonl(data[split])),
    },
  ]),
);

const sourceFiles = [
  "training/generate.ts",
  "training/catalogue-dataset.ts",
  "training/dataset.ts",
  "training/augment-phrasing.ts",
  "training/augment-prices.ts",
  "training/augment-context.ts",
  "packages/tokenizer/src/index.ts",
  "packages/parser-rules/src/lexicon.ts",
  "packages/catalog-vuori/src/adapter.ts",
  "packages/parser-price/src/index.ts",
  "packages/parser-model/src/index.ts",
];
const sourceHashes = Object.fromEntries(
  await Promise.all(
    sourceFiles.map(async (file) => [
      file,
      sha256(await readFile(new URL(`../${file}`, import.meta.url), "utf8")),
    ]),
  ),
);

const manifest = fresh
  ? {
      version: 2,
      generatedAt: new Date().toISOString(),
      provenance:
        "Assistant-authored synthetic catalogue-grounded queries; not independently human-labeled or real-user traffic.",
      generationMode: "fresh",
      seed: 20261013,
      augmentationSeeds: {
        phrasing: 20261013,
        prices: 20261014,
        context: 20261015,
      },
      corpusSha256: sha256(corpus),
      handwrittenTargetsUsed: false,
      evaluationExclusionSha256: sha256(exclusionsText),
      sourceHashes,
      splitPolicy:
        "Disjoint source styles and template families; normalized queries deduplicated across splits and all currently reserved evaluation hashes excluded at every stage. Catalogue examples plus neutral phrasing/currency, explicit price bounds and neutral for contexts; material-balanced sampling; vocabulary from training queries only.",
      splits: splitRecords,
      vocabularySize: vocabulary.length,
      labels: catalogueLabels,
    }
  : lineage["v6.1"];

// --- Write outputs, or compare against the saved export with --verify -----

if (verifyOnly) {
  const saved = await readJson(new URL("generated/contract.json", outputRoot));
  if (JSON.stringify(saved) !== JSON.stringify(contract))
    throw Error("Contract differs from the recorded export");
  const savedManifest = await readJson(new URL("manifest.json", outputRoot));
  if (
    savedManifest.corpusSha256 !== sha256(corpus) ||
    savedManifest.evaluationExclusionSha256 !== sha256(exclusionsText)
  )
    throw Error(
      "Dataset source or reserved hashes differ from the saved manifest",
    );
  for (const split of splitsOf(data)) {
    const recorded = savedManifest.splits[split].sha256;
    if (
      splitRecords[split]!.sha256 !== recorded ||
      sha256(
        await readFile(new URL(`generated/${split}.jsonl`, outputRoot), "utf8"),
      ) !== recorded
    )
      throw Error(`Saved dataset differs: ${split}`);
  }
} else if (!dryRun) {
  await mkdir(new URL("generated/", outputRoot), { recursive: true });
  for (const split of splitsOf(data))
    await writeFile(
      new URL(`generated/${split}.jsonl`, outputRoot),
      toJsonl(data[split]),
    );
  await writeFile(
    new URL("generated/contract.json", outputRoot),
    JSON.stringify(contract, null, 2) + "\n",
  );
  await writeFile(
    new URL("manifest.json", outputRoot),
    JSON.stringify(manifest, null, 2) + "\n",
  );
  const samples = Object.fromEntries(
    Object.entries(data).map(([split, rows]) => [split, rows.slice(0, 3)]),
  );
  await writeFile(
    new URL("samples.json", outputRoot),
    JSON.stringify(samples, null, 2) + "\n",
  );
}

const counts = Object.fromEntries(
  Object.entries(data).map(([split, rows]) => [split, rows.length]),
);

console.log(
  JSON.stringify({
    mode: fresh ? "fresh" : "reproduction",
    written: !verifyOnly && !dryRun,
    verified: verifyOnly,
    examples: counts,
    vocabulary: vocabulary.length,
    corpusSha256: sha256(corpus),
    splitSha256: Object.fromEntries(
      Object.entries(splitRecords).map(([split, record]) => [
        split,
        record.sha256,
      ]),
    ),
  }),
);
