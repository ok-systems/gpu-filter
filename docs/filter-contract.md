# Filter contract

`packages/core/src/types.ts` is the public TypeScript contract.
`validateFilter(unknown)` validates JSON/parser output and returns a copy.
Unknown keys, unsupported enum values, empty facet lists, invalid money values,
and empty price ranges throw `TypeError` instead of being silently ignored.

## Example

```json
{
  "categories": ["joggers"],
  "genders": ["mens"],
  "colors": [{ "kind": "group", "value": "black" }],
  "sizes": ["M"],
  "price": {
    "currency": "USD",
    "max": { "amountMinor": 12000, "inclusive": false }
  }
}
```

This matches available men's joggers with a black-group colorway and a size M
variant priced below $120.00. Every condition must hold on the same colorway and
variant. A black size S and a blue size M cannot satisfy a black size M query.

## Facets

- `gift: true`: only explicitly accessory colorways with a labeled gift variant
  in USD strictly below $100. Price, accessory classification and stock are
  rechecked on the actual matching colorway/variant. False/negation unsupported.
- `materials`: all requested source-evidenced materials must be present on the
  same colorway. Blends/components may qualify; percentages and mandatory
  blend/organic/recycled qualifiers require clarification.

- `materialsAny`: at least one listed source-evidenced material must be present
  on the matching colorway. Can be combined with required `materials` in structured filters.

- Categories: jacket, hoodie, vest, sweatshirt, joggers, pants, shorts,
  boardshorts, leggings, shirt, t-shirt, polo, tank, bra, dress, skirt, shoes,
  hat, bag, underwear, accessory, top, socks.
- Genders: `mens`, `womens`; future parsers normalize common English spellings.
- Colors: `group` matches the source's broad color group; `name` matches a full
  named color such as Charcoal Heather. Matching ignores case and outer spaces.
  No color is inferred from images or names. Source groups such as `natural / tan`
  and `yellow / gold` are retained; parsers will normalize synonyms to those keys.
- Sizes: exact source option values, case-insensitive. Numeric clothing sizes
  are strings; combined shoe sizing needs explicit disambiguation. Size lists
  are never matched against unrelated colorways.
- Features: water-resistant, waterproof, moisture-wicking, quick-drying,
  anti-odor, 4-way-stretch, 2-way-stretch, recycled-content. All requested features
  must be present. Water resistance never implies waterproofing. Features use
  explicit source labels, not inferred descriptions.
- `availableOnly`: defaults to `true`. Set `false` to include sold-out variants.

Values within categories, genders, colors, or sizes are OR; separate facets are
AND. The structured API supports multi-value facets. Natural-language OR currently
supports adjacent color/category/material lists; cross-clause OR requires clarification.

The Vuori adapter maps category nouns in colorway names/subtitles and uses the
source type as fallback. Some source colorways have an empty type; for those,
the family source type is the fallback. `top` is assigned from the source's
`taxonomy.tier3 === "Tops"`. These mappings are inspectable heuristics and may be
refined as examples reveal gaps. Categories are not a hierarchical taxonomy:
"joggers" does not automatically mean "pants", and "boardshorts" does not
automatically mean "shorts". A colorway may have more than one explicit category.

## Money

All amounts use integer minor units, with explicit bound inclusivity:

| Phrase | Bound |
| --- | --- |
| under/below $100 | max 10000, exclusive |
| up to/at most $100 | max 10000, inclusive |
| over/above $100 | min 10000, exclusive |
| at least $100 | min 10000, inclusive |
| between $50 and $100 | inclusive min 5000 and max 10000 |
| exactly $100 | inclusive min and max 10000 |

The first catalog uses USD cents. Price filters always require a currency;
the matcher compares currency codes and does not convert. EUR or GBP filters
therefore yield no USD variants. Future parsers should preserve explicit
currencies and use the configured catalog currency for bare amounts.

Prices in a result are computed from **matching variants only**, grouped by
currency. They do not reuse the source family's range, which can include
nonmatching or unavailable options. The display variant and image are from the
first matching colorway, in stable source order. Result order is also source
order; relevance ranking and price sorting are future concerns.

## Parser issues and evaluation

A parser returns `{ filters, issues }`. Issue codes distinguish negation,
OR, subjective prices, currency conversion requests, ambiguous sizes, and unknown
terms, invalid prices, conflicting filters, and uncertain model predictions.
The learned parser uses `uncertain-model` when an embedding is unknown or a
prediction cannot be accepted confidently. Safe recognized facets may be retained in a partial result. Consumers
should require `issues.length === 0` before automatically applying a query; the
matcher itself accepts only already-approved structured filters. `searchQuery`
enforces this guard for both synchronous and asynchronous parsers.

The 50 handwritten fixtures pair queries with expected filters and issues. A
few include required style IDs to ground them in the snapshot. They are authored
targets, not output generated by a parser. The rules baseline now evaluates
against these targets. Insulation is intentionally reported
as an unknown feature until an authoritative source-to-feature mapping is added.
Do not train on this suite; use separate synthetic data and held-out template
families when training the model.

Adjacent color/category lists populate existing alternatives. Material OR uses
`materialsAny`; material AND keeps `materials`. Different facets require the
same matching colorway/variant. Cross-clause and price OR remain unsupported.

Current list grammar and ALL/ANY semantics: [facet lists](facet-lists.md).
