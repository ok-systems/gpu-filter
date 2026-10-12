# Synthetic token-role dataset

Run `npm run generate:training` to rebuild the ignored `generated/` directory.
The tracked `manifest.json` records split sizes, seed, hashes, and template IDs;
`samples.json` shows the labeled format. The generator does not read the
handwritten `tests/fixtures/queries.json` evaluation suite.

The dataset has 6,400 training, 1,600 validation, and 1,600 test queries. Whole
template families are assigned to each split; normalized duplicate queries are
removed across all splits. Shared vocabulary comes from explicit category,
gender, size, feature, and color-group aliases plus captured catalog color names.
Labels come from annotated segments, never predictions of the rules parser.

Each row stores the original query, template ID, normalized tokens, UTF-16 source
offsets, and BIO labels. Roles are category, gender, color, size, feature, price,
availability, unsupported; `O` marks filler text. Entire price expressions form
one span. The future decoder must interpret amounts, currencies, operators, and
unsupported expressions using the original text and filter contract.

Generated cases include omitted facets, numeric waist sizes, alpha sizes,
multi-token colors, currencies, decimal prices, stock phrases, case changes,
curly apostrophes, and a small explicit set of unsupported phrases. These are
synthetic examples, not annotated customer searches. Template holdout evaluates
different combinations/orderings of shared terms; it does not measure unseen
vocabulary or real-user robustness. Some variants share sentence fragments.
