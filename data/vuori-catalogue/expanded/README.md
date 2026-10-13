# Expanded Vuori source snapshot and derived training tags

This is a separate capture from the original 100-style baseline. The importer
requests up to 1,000 distinct style/family IDs in public sitemap order, excluding
gift cards. If fewer styles are discovered, `--allow-partial` records the actual
count and exhausted discovery rather than inventing products. Colorways are
Shopify products; they are counted separately from styles and size variants.
Style identity uses the source family ID, falling back to the handle when no
family is supplied, consistently with the original capture.
See `manifest.json` for actual counts, timestamps, failures, and coverage.

Captured on **13 October 2026**: **753 styles, 2,563 colorways, and 17,488 size
variants** (11,741 available for sale). All 3,413 public product sitemap URLs
were traversed, using 990 paced page requests and skipping already-known
colorways. There were no failed pages. The sitemap was exhausted before reaching
1,000 distinct source styles.

Derived labels cover **76 gift-eligible styles**, **166 gift-eligible colorways**,
and **303 qualifying variants**, of which 263 were available for sale.
Explicit material evidence was found for **2,562 of 2,563 colorways**, spanning
29 named material tags and 6,358 evidence observations. The untagged colorway's
material stays unknown; unspecified fabric components such as “Other” do not
become invented materials.

`products.json`, `facets.json`, and `raw/` preserve source facts. Baseline data,
the current demo, handwritten evaluation suite, and trained weights are not
replaced by this capture. Missing materials remain unknown. Images are remote
URLs only. Current prices and stock are snapshots, not live inventory.

The `derived/` directory owns additional labels:

- `tags.json`: per-style groups of per-colorway tags and supporting evidence.
- `training-products.jsonl`: colorway-level corpus with descriptions, fabric
  composition, taxonomy, variant-specific tags, and source provenance.
- `manifest.json`: policy, input/output hashes, counts and material coverage.
- `validation.json`: completed full-corpus gift/evidence/hash checks and
  byte-identical offline reconstruction of products and facets.

For example, the $30 S6 Wordmark Mizu Water Bottle receives `gift` and
`material:stainless-steel`; the $98 Vuori Pickleball Paddle receives `gift`,
`material:carbon-fiber`, `material:polypropylene` and `material:cotton` (the
description explicitly identifies its cover). Each tag has source evidence.

## Tag rules

`gift` requires explicit Accessories taxonomy (`tier1` or `tier3`), or source
category Accessories/Bags/Headwear/Shoes, plus a current **USD price strictly
below 10,000 cents on the same variant**. Vuori classifies footwear in Accessories,
so it is included. Exactly $100 does not qualify; foreign prices are not converted.
Availability is separate: a sold-out variant can meet this descriptive rule,
but only available qualifying IDs describe purchasable options.

A colorway's `gift` summary means **at least one** variant qualifies. Its
`giftEligibleVariantIds` and `availableGiftEligibleVariantIds` state exactly
which variants. Training rows also carry each variant's own tags. Material
labels and gift tags are never unioned across styles or unrelated colorways.

`material:<name>` requires an allowlisted explicit term in the written
`description` or structured `fabricCare.fabric` composition. Evidence records
the complete source text/path, matched phrase and UTF-16 start/end offsets,
directly stated percentage (otherwise null), and explicit recycled/organic
modifiers. Elastane/spandex/Lycra normalize to elastane; other fiber terms such
as polyamide/nylon and rayon/viscose stay distinct. Fabric names, colors, images,
product titles and care instructions cannot supply material labels. Tencel is
retained as explicitly named, not assumed to mean lyocell or modal; Lenzing
ECOVERO is also retained as named rather than inferred as another fiber. Unrecognized
marketing names such as DreamKnit do not imply a fiber. Common
faux/vegan qualifiers, comparisons such as cotton-like, and direct negation are
filtered; this is a conservative rule-based extraction, not human-certified
composition or an exhaustive language parser. A product may contain several
materials, including different components such as an accessory cover.

These labels now feed the v0.2.0 query model and material/gift matcher. See
`docs/gift-material-training.md` for the versioned training pipeline and filter
semantics. The capture/tagging manifest's `modelRetrained: false` records that
tag extraction itself did not train a model; training artifacts live separately
in `models/tiny-filter-v2`. No labels are presented as original Vuori tags.

## Reproduce

From the repository root:

```sh
python3 data/vuori-catalogue/import_catalogue.py --limit 1000 --allow-partial --output-dir data/vuori-catalogue/expanded
python3 data/vuori-catalogue/tag_catalogue.py
python3 data/vuori-catalogue/test_tags.py
```

The importer reuses existing raw captures and fetches new pages sequentially
with a delay. Add `--offline` to rebuild solely from the saved sitemap and raw
data. This still records `offline: true`; absent uncached pages do not establish
live availability. Regenerate derived labels after each changed source capture.
Material percentages are observations, not a sum across repeated fields.
