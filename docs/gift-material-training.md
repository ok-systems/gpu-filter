# Gift and material filters: model v0.2.0

```ts
import { parse } from "gpu-filter";
const result = await parse("cotton gifts under $100", { backend: "webgpu" });
// filters: { materials: ["cotton"], gift: true,
//            price: { currency: "USD", max: { amountMinor: 10000, inclusive: false } } }
```

The public API defaults to the rules baseline under `auto`; explicit CPU and
WebGPU execute the new learned weights. Both learned runtimes use the same
tokenizer and strict span decoder. There is no rules fallback. v1 artifacts and
the original 100-style data/evaluation remain intact.

## Filter semantics and source labels

`gift: true` selects only a variant labeled as gift-eligible on an explicitly
classified accessory colorway, in USD, strictly below 10,000 cents. The matcher
rechecks currency, current variant price, and accessory classification. Stock
matching remains enabled by default. The model does not invent a price bound or
category for the word gift: it emits the gift facet and the matcher applies its
defined policy. `gift: false` and natural-language negation are unsupported.

`materials` is an AND list: every material must be evidenced on the same
colorway. It means material presence, including blends and accessory components;
it does not mean 100% composition. Spandex/Lycra map to elastane. Other named
fibers/brands retain source semantics; percentages, recycled/organic material
qualifiers and component-specific requests need a richer contract and are not
implemented. Unknown material words require clarification.

`packages/catalog-vuori/src/enrichment.ts` joins the derived tags by exact
colorway/variant IDs and validates gift-price/accessory membership. Raw source
facts remain unmodified. The demo projects the 753-style expanded capture,
including material arrays, accessory classification and per-variant gift tags.
Tag evidence remains in `data/vuori-catalogue/expanded/derived/`, outside browser
assets. The expanded catalogue is not bundled into the importable model API.

## Training separation

The v2 generator uses the tagged product corpus and annotated phrase segments.
It never uses parser predictions or handwritten filter targets to create labels.
Source style IDs are assigned deterministically by SHA-256 to train/validation/
test buckets (80/10/10); all colorways of one style stay together. Template
families are separately held out, and normalized duplicate queries are removed
across splits. Material-balanced sampling prevents rare terms such as stainless
steel and carbon fiber from disappearing behind polyester/cotton frequencies.

`training/evaluation-exclusions.json` reserves exact normalized query hashes
from the two handwritten development suites. The generator reads hashes, not
evaluation answers. This prevents coincidental short-query overlap. The suites
are used during development, so results are not a blind real-user accuracy study.
Vocabulary comes only from training queries; unseen held-out color/material
tokens map to unknown and are conservatively rejected by the decoder.

The v2 BIO label contract adds gift/material to the eight existing roles (21
labels including O). The architecture remains a 24-wide embedding, two 32-wide
convolution/ReLU layers, and a linear classifier. CPU/WebGPU tensor validation
supports both versioned contracts; output sizes come from manifest label count.
The training run selects checkpoints by validation macro F1, then reports test
token/sequence metrics. These metrics differ from complete filter accuracy.

## Reproduce and validate

```sh
npm run generate:training:v2
npm run train:model:v2
MODEL_DIR=models/tiny-filter-v2 npm run test:model
npm run evaluate:cpu -- --write
npm run evaluate:tags -- --write
npm run check
npm run build
```

Generated JSONL datasets and checkpoints are ignored; tracked manifests,
samples, weights, parity fixtures and evaluation reports record lineage. v1
generator/trainer commands still reproduce the archived baseline independently.

The demo defaults to WebGPU and `cotton gifts under $100`. Run `npm run dev`,
then open `/gpu-validation.html` to validate reference logits, CPU/GPU agreement,
the original 50 queries plus 25 gift/material queries, concurrent calls, input
guards and runtime recreation. `models/tiny-filter-v2/` holds current reports.
The GPU validation remains a single browser/adapter check, not a speed benchmark.
Broader evaluation, unknown-vocabulary handling, quantization and performance
measurement remain later stages.
