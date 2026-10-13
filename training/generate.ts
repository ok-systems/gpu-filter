import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {generateCatalogueDataset, catalogueLabels, vocabularyKey} from './catalogue-dataset.ts';
import type {ProductRow, GroundedExample} from './catalogue-dataset.ts';
import type {Split} from './dataset.ts';
import {augmentPhrasing} from './augment-phrasing.ts';
import {augmentContext} from './augment-context.ts';

const root = new URL('../data/training/', import.meta.url);
const corpus = await readFile(new URL('../data/vuori-catalogue/expanded/derived/training-products.jsonl', import.meta.url), 'utf8');
const rows: ProductRow[] = corpus.trim().split('\n').map(line => JSON.parse(line));
const lineage = JSON.parse(await readFile(new URL('./lineage.json', import.meta.url), 'utf8'));
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
if (sha(corpus) !== lineage['v6.1'].corpusSha256) throw Error('Catalogue differs from the recorded training source');
// Read only reserved hashes, never benchmark targets or parser predictions.
const exclusions = new Set<string>(JSON.parse(await readFile(new URL('./evaluation-exclusions.json', import.meta.url), 'utf8')).queryHashes);
function clean(data: Record<Split, GroundedExample[]>, reserved = exclusions) {
  const seen = new Set<string>();
  for (const split of Object.keys(data) as Split[]) data[split] = data[split].filter(row => {
    const key = row.tokens.map(t => t.normalized).join(' ');
    if (row.unsupported && row.tokens.some(t => t.normalized === 'or')) return false;
    if (seen.has(key)) return false;
    seen.add(key);
    return !reserved.has(sha(key));
  });
  return data;
}
function verify(data: Record<Split, GroundedExample[]>, stage: string) {
  for (const split of Object.keys(data) as Split[]) {
    const content = data[split].map(row => JSON.stringify(row)).join('\n') + '\n';
    if (sha(content) !== lineage[stage].splits[split].sha256) throw Error(`Training lineage mismatch: ${stage}/${split}; refusing to replace the recorded corpus`);
  }
}
// Preserve source call order: the original adapter exposes mutable fallback lists.
const lists = generateCatalogueDataset(rows, 2400, true, true);
const conversational = generateCatalogueDataset(rows, 1200, true);
const compact = generateCatalogueDataset(rows);
let data = clean(Object.fromEntries((Object.keys(lists) as Split[]).map(split => [split, [...compact[split], ...conversational[split], ...lists[split]]])) as Record<Split, GroundedExample[]>, new Set<string>(lineage.baseExclusionHashes));
verify(data, 'v4');
data = clean(augmentPhrasing(data), new Set<string>(lineage.phrasingExclusionHashes));
verify(data, 'v5');
data = clean(augmentContext(data));
verify(data, 'v6.1');
const vocabulary = ['<pad>', '<unk>', '<number>', ...[...new Set(data.train.flatMap(row => row.tokens.map(t => vocabularyKey(t.normalized))))].filter(t => t !== '<number>').sort()];
const contract = {version: 2, tokenizer: 'gpu-filter-tokenizer-v1', offsets: 'utf16', numericToken: '<number>', paddingId: 0, unknownId: 1, labels: catalogueLabels, vocabulary};
if (process.argv.includes('--verify')) {
  const saved = JSON.parse(await readFile(new URL('generated/contract.json', root), 'utf8'));
  if (JSON.stringify(saved) !== JSON.stringify(contract)) throw Error('Contract differs from the recorded export');
} else {
  await mkdir(new URL('generated/', root), {recursive: true});
  for (const split of Object.keys(data) as Split[]) await writeFile(new URL(`generated/${split}.jsonl`, root), data[split].map(row => JSON.stringify(row)).join('\n') + '\n');
  await writeFile(new URL('generated/contract.json', root), JSON.stringify(contract, null, 2) + '\n');
  // Preserve the original manifest and its provenance; generation must reproduce its hashes.
  await writeFile(new URL('manifest.json', root), JSON.stringify(lineage['v6.1'], null, 2) + '\n');
  await writeFile(new URL('samples.json', root), JSON.stringify(Object.fromEntries(Object.entries(data).map(([split, samples]) => [split, samples.slice(0, 3)])), null, 2) + '\n');
}
console.log(JSON.stringify({verified: true, examples: Object.fromEntries(Object.entries(data).map(([split, samples]) => [split, samples.length])), vocabulary: vocabulary.length}));
