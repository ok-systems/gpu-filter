# Conversational filters (model v0.3.0)

Historical v3 milestone. Current list/material semantics are in [facet lists](facet-lists.md).

```ts
import { parse } from "gpu-filter";
await parse("White or grey pants", { backend: "webgpu" });
// categories: ["pants"], colors: [{kind:"group",value:"white"}, {kind:"group",value:"grey"}]
await parse("Socks thar are white and under $50", { backend: "webgpu" });
// categories: ["socks"], colors: [{kind:"group",value:"white"}], price.max: 5000 (exclusive, USD)
```

Adjacent color alternatives use OR; the category, price, stock, materials and
other facets remain AND constraints. This works with broad colors and exact
catalogue color names supplied through `namedColors`. Gray and grey are aliases.
Three or more adjacent alternatives are allowed. Different colors joined with
AND remain ambiguous: a single colorway cannot be assumed to have both colors.

OR across whole clauses, categories, materials or prices is still rejected.
For example, `white pants or grey socks` needs a future grouped Boolean filter
contract. Negation and percentage/composition requirements remain unsupported.
The parser does not silently drop unsupported logic.

Socks now have a distinct category mapped from explicit sock product titles;
saved source snapshots are unchanged. Conversational connector training includes
`that are`, `which are`, `I'm looking for`, `could you show me`, `do you have`,
`with a price under…`, and the specific typo `thar`. This is a finite vocabulary, not arbitrary typo
correction or unrestricted natural-language understanding. Punctuation preserves
original offsets and does not require a learned semantic label.

V3 mixes the previous synthetic templates with conversational examples, color
alternatives and more varied category ordering. Styles and template families
remain separated across splits; normalized queries are deduplicated and exact
handwritten evaluation texts are excluded by hash. Expected labels come from
annotated segments, never parser predictions. The handwritten suite is a
development check, not a blind real-user accuracy estimate.

Source data, generator code, generated training data and runtime artifacts stay
separate. V1/v2 model artifacts remain archived. `auto` still selects the rules
baseline; explicit CPU/WebGPU execute v3 weights with no fallback.

```sh
npm run generate:training:v3
npm run train:model:v3
MODEL_DIR=models/tiny-filter-v3 npm run test:model
npm run evaluate:cpu -- --write
npm run evaluate:tags -- --write
npm run evaluate:conversation -- --write
npm run check
npm run build
```

Open `/gpu-validation.html` in the demo to check real WebGPU parity, Boolean
scope, the conversational suite, earlier query suites and runtime recovery.
