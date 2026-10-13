# Facet lists (model v0.4.0)

```ts
await parse("Red, white or grey pants under $200", {backend:"webgpu"});
// colors: red OR white OR grey; categories: pants; USD price < 20000 cents
await parse("Cotton or woll tops", {backend:"webgpu"});
// materialsAny: ["cotton", "wool"], categories: ["top"]
```

Adjacent identified colors, categories and materials can form lists of any
length. Commas, OR, and the Oxford comma are supported. Duplicate canonical
values are removed in source order. There is no separate list-item cap; the
learned runtime still accepts at most 128 tokens and 8192 UTF-16 code units.
Unknown terms and low-confidence spans require clarification rather than being
dropped. Supplied exact color names still need to be recognized by the model's
vocabulary; there is no automatic general spelling correction. `woll` is an
explicit query alias for wool and original text/offsets remain unchanged.

Colors and categories in a list are alternatives. `materialsAny` is a new
optional nonempty array of canonical materials: at least one must be evidenced
on the matching colorway. Existing `materials` remains ALL semantics. Material
lists ending in AND require every listed material; OR or comma-only lists are
alternatives. `cotton, wool and nylon` requires all three, while
`cotton, wool or nylon` requires one. Source spans point to the appropriate
`materials` or `materialsAny` field. The structured API can combine both fields
when an application needs required materials plus alternatives.

Different facets remain AND, evaluated on the same colorway and variant. For
example, a color list and category list below $200 select only variants satisfying
all three constraints; the matcher never joins a price/stock/size from another
colorway. Material evidence still means presence, including blends/components,
not 100% composition. Gift policy and default availability are unchanged.

Mixed AND/OR inside a list, separate repeated alternative groups in one facet,
OR across whole clauses, and OR across prices remain unsupported. Examples:
`cotton or wool and nylon tops`, `red shirts or grey pants`, and
`under $50 or over $100`. These need explicit Boolean grouping in a future
contract. Colors/categories joined with AND still require clarification if
values differ.

The shared list module operates only on identified spans and connectors. The
learned decoder gets spans from the model's BIO predictions and validates their
confidence/aliases; it never invokes the rules parser. Rules use the same scope
semantics over their own identified spans. All learned layers still run on WebGPU
with the explicit GPU backend; no fallback is hidden.

V4 mixes compact, conversational and variable-length synthetic list examples.
Styles/templates remain split, queries deduplicated, and exact development query
texts reserved by hash. Handwritten targets are never training labels. Existing
fixtures for category/material OR now expect supported alternatives; archived
model reports describe their historical contract. Original source snapshots and
v1/v2/v3 weights remain separate from the new model.

```sh
npm run generate:training:v4
npm run train:model:v4
MODEL_DIR=models/tiny-filter-v4 npm run test:model
npm run evaluate:lists -- --write
npm run evaluate:conversation -- --write
npm run evaluate:tags -- --write
npm run evaluate:cpu -- --write
npm run check
npm run build
```

The browser validation page checks all development suites on real WebGPU against
CPU outputs and PyTorch fixtures. These are development results, not a blind
real-user accuracy study or a performance benchmark.

Current CPU development checks: all 41 supported original queries, all 17
gift/material queries, all 17 conversational queries and all 16 facet-list
queries accept exact filters. All unsupported cases in these suites are blocked.
114 Node tests and two Python model/export checks pass.
