# V5 dataset

Run `npm run generate:training:v5`. Requires the original v4 generated JSONL;
its per-split hashes are verified against the preserved v4 manifest. Labels and
target filters originate from annotated training examples, never benchmark/parser
outputs. Augmentation is in training/dataset-v5.ts. Styles/template families remain
split, normalized queries deduplicated, and reserved evaluation hashes excluded.
Tracked manifest/samples preserve lineage; generated data remains ignored.
