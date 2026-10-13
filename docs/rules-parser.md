# Rules parser baseline

The rules parser is a local, deterministic comparison point for the future
learned parser. It performs no inference, network access, or catalog matching.
Its explicit aliases live separately in `packages/parser-rules/src/lexicon.ts`.

```ts
import { createRulesParser } from '../packages/parser-rules/src/index.ts';

const parser = createRulesParser({
  defaultCurrency: 'USD',
  namedColors: ['Charcoal Heather', 'Navy Heather'],
});
const result = parser.parse('Charcoal Heather joggers under $120');
const analysis = parser.analyze('Charcoal Heather joggers under $120');
```

`parse` returns the shared `{ filters, issues }` contract. `analyze` additionally
returns tokens with original text, normalized text, start/end offsets, and roles.
Roles include category, gender, color, size, feature, material, gift, price,
availability, ignored, and issue.
The tokenizer preserves JavaScript UTF-16 string offsets even when the query has
curly apostrophes, Unicode hyphens, emoji, and currency symbols. These coarse
roles are diagnostic annotations, not the final training-label specification.

## Supported grammar

- Case-insensitive English category aliases, possessive genders, and explicit
  source features. Longer aliases win, so “polo shirts” is a polo and “tank tops”
  is a tank.
- Broad color groups and injected named-color vocabulary. Longer color names
  win; “Charcoal Heather” is an exact name. Colors are not inferred from images.
- Letter sizes, aliases such as “extra large”, and marked numeric waist sizes
  from 20 to 60 (for example “size 32”). Bare numeric values are not sizes.
  Numeric shoe sizes are not supported in the initial grammar.
- Under/below, over/above, at least, at most/up to, exactly, and between X and Y.
  Price inclusivity follows the filter contract. Bare amounts use the configured
  default currency. USD/EUR/GBP symbols, codes, and names are recognized.
- At most two decimal places and safe integer cent values. A range can inherit
  a currency from either endpoint; different endpoint currencies are invalid.
- Explicit inclusion of sold-out variants, e.g. “show sold-out shorts too” or
  “include sold-out shorts”. This means include both available and unavailable
  variants. Sold-out-only requests require clarification because that behavior
  is not represented by `availableOnly: false`.

Unknown phrases, negation, OR outside adjacent color/category/material lists, subjective price words, currency conversion,
ambiguous sizes, invalid price ranges, and conflicting repeated constraints
produce issues. Phrases are preserved in their original spelling. Repeated
identical facets are deduplicated. Adjacent colors/categories joined with OR or commas become alternatives; materials
use `materialsAny` for alternatives and `materials` for required values. Other repeated facets
require clarification. Multiple features and materials are supported as AND.

Unconnected price clauses such as “over $50 under $100” produce a conflict.
Complementary bounds joined with AND/BUT and explicit price paraphrases are
supported; see [price grammar](../training/grammar.md). The parser does not interpret
product names, fuzzy spelling, arbitrary synonyms, ratings, activities, shoe
size systems, or every possible natural-language operator. The lexicon can be
extended independently of the matcher.

## Search composition

`packages/search/src/index.ts` accepts a catalog and any parser implementing
`parse(query): ParseResult | Promise<ParseResult>`. It can therefore use this
synchronous baseline or a future asynchronous WebGPU backend without changing
the matching code.

```ts
const result = await searchQuery(query, catalog, parser);
```

- `matched`: parsing succeeded; `results` contains zero or more matches.
- `needs-clarification`: the query has issues; results are withheld completely.

An empty result for an EUR price filter is distinct from a query that needs
clarification: the USD catalog simply has no matching-currency variants.

## Evaluate and inspect

```sh
npm run evaluate:rules
npm run search:query -- 'water-resistant jackets size M under $150'
npm run search:query -- 'cheap joggers'
```

The second search example returns issues and exit code 2. Token annotations are
included in CLI output. `npm run check` covers the original 50 handwritten
targets plus additional composition/edge cases and real-catalog integration.
The evaluation compares complete filter objects and issue codes/phrases, not
just token accuracy. Because the baseline was developed against those targets,
50/50 describes development-suite coverage, not broad language understanding.

The handwritten fixtures remain separate from future synthetic training data.
Model evaluation will also need held-out templates and fresh queries that did
not inform model development.

Conversational connectors, the `thar` typo and socks are supported; see
[facet-list semantics](facet-lists.md).
