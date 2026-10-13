# Frozen shopping query evaluation

Model 0.5.0; suite shopping-v1. Targets were frozen before inference; use: regression informed by previous benchmark findings.

| Backend | Cohort | Cases | Exact parses | Correct clarifications | Rejections of parseable intent | Incorrect accepted |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| cpu | contract | 120 | 120 | 0 | 0 | 0 |
| cpu | extension | 60 | 0 | 0 | 60 | 0 |
| cpu | clarify | 70 | 0 | 70 | 0 | 0 |
| rules | contract | 120 | 116 | 0 | 4 | 0 |
| rules | extension | 60 | 0 | 0 | 60 | 0 |
| rules | clarify | 70 | 0 | 69 | 0 | 1 |

## Learned model failures

- **shopping-121 / polite-phrasing / unnecessary-rejection**: Could you help me find a pair of white socks?
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: help, pair.
- **shopping-122 / polite-phrasing / unnecessary-rejection**: I’d love a grey hoodie.
  - Diagnostics: uncertain-model; unknown tokens: love.
- **shopping-123 / polite-phrasing / unnecessary-rejection**: Show whatever you have in blue trousers.
  - Diagnostics: uncertain-model; unknown tokens: whatever.
- **shopping-124 / polite-phrasing / unnecessary-rejection**: I’m after cotton tops today.
  - Diagnostics: unknown-term, uncertain-model, uncertain-model; unknown tokens: after, today.
- **shopping-125 / polite-phrasing / unnecessary-rejection**: Looking to buy a black jacket.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: buy.
- **shopping-126 / polite-phrasing / unnecessary-rejection**: Any chance you have red shorts?
  - Diagnostics: uncertain-model; unknown tokens: chance.
- **shopping-127 / polite-phrasing / unnecessary-rejection**: Let me see your linen shirts.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model; unknown tokens: let, see, your.
- **shopping-128 / polite-phrasing / unnecessary-rejection**: I’d prefer skirts in purple.
  - Diagnostics: uncertain-model; unknown tokens: prefer.
- **shopping-129 / polite-phrasing / unnecessary-rejection**: Show your selection of wool sweatshirts.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: your, selection.
- **shopping-130 / polite-phrasing / unnecessary-rejection**: Can you suggest some white hats?
  - Diagnostics: uncertain-model; unknown tokens: suggest.
- **shopping-131 / price-paraphrases / unnecessary-rejection**: Socks for less than $24.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model; unknown tokens: less, than.
- **shopping-132 / price-paraphrases / unnecessary-rejection**: Pants costing more than $99.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model, uncertain-model; unknown tokens: costing, more, than.
- **shopping-133 / price-paraphrases / unnecessary-rejection**: A jacket priced at $128.
  - Diagnostics: uncertain-model, invalid-price; unknown tokens: priced.
- **shopping-134 / price-paraphrases / unnecessary-rejection**: Hats no more than $39.
  - Diagnostics: unsupported-negation; unknown tokens: no, more, than.
- **shopping-135 / price-paraphrases / unnecessary-rejection**: Tops with a maximum price of $87.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: maximum.
- **shopping-136 / price-paraphrases / unnecessary-rejection**: Shorts with a minimum price of $61.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: minimum.
- **shopping-137 / price-paraphrases / unnecessary-rejection**: Keep socks below a budget of $27.
  - Diagnostics: uncertain-model, unknown-term, subjective-price, uncertain-model; unknown tokens: keep, budget.
- **shopping-138 / price-paraphrases / unnecessary-rejection**: Find tees for $58 exactly.
  - Diagnostics: uncertain-model, uncertain-model, unknown-term; unknown tokens: none.
- **shopping-139 / price-paraphrases / unnecessary-rejection**: Dresses costing $90 or less.
  - Diagnostics: unsupported-or; unknown tokens: costing, less.
- **shopping-140 / price-paraphrases / unnecessary-rejection**: Jackets priced from $100 to $170.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model; unknown tokens: priced.
- **shopping-141 / compound-price / unnecessary-rejection**: Grey pants over $70 but under $140.
  - Diagnostics: uncertain-model, conflicting-filters; unknown tokens: but.
- **shopping-142 / compound-price / unnecessary-rejection**: Socks above $10 and below $25.
  - Diagnostics: conflicting-filters; unknown tokens: none.
- **shopping-143 / compound-price / unnecessary-rejection**: Jackets at least $120 and at most $200.
  - Diagnostics: conflicting-filters; unknown tokens: none.
- **shopping-144 / compound-price / unnecessary-rejection**: Tees below $80 but at least $40.
  - Diagnostics: uncertain-model, conflicting-filters; unknown tokens: but.
- **shopping-145 / compound-price / unnecessary-rejection**: Shorts under $90 and over $50.
  - Diagnostics: conflicting-filters; unknown tokens: none.
- **shopping-146 / compound-price / unnecessary-rejection**: Skirts from £60 up to £95.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: none.
- **shopping-147 / compound-price / unnecessary-rejection**: Find trousers from €85 to €150 inclusive.
  - Diagnostics: invalid-price, uncertain-model; unknown tokens: inclusive.
- **shopping-148 / compound-price / unnecessary-rejection**: Caps above $20 and up to $35.
  - Diagnostics: conflicting-filters; unknown tokens: none.
- **shopping-149 / compound-price / unnecessary-rejection**: Cotton tops between $45–$85.
  - Diagnostics: invalid-price, unknown-term, unknown-term, uncertain-model; unknown tokens: none.
- **shopping-150 / compound-price / unnecessary-rejection**: A hoodie with price $70 to $110.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: none.
- **shopping-151 / obvious-spelling / unnecessary-rejection**: Find whte socks please.
  - Diagnostics: uncertain-model; unknown tokens: whte.
- **shopping-152 / obvious-spelling / unnecessary-rejection**: I need cottom tops.
  - Diagnostics: uncertain-model; unknown tokens: cottom.
- **shopping-153 / obvious-spelling / unnecessary-rejection**: Show grey pnts.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: pnts.
- **shopping-154 / obvious-spelling / unnecessary-rejection**: Some polyster leggings please.
  - Diagnostics: uncertain-model; unknown tokens: polyster.
- **shopping-155 / obvious-spelling / unnecessary-rejection**: Black jakets below $160.
  - Diagnostics: uncertain-model; unknown tokens: jakets.
- **shopping-156 / obvious-spelling / unnecessary-rejection**: Find blue tshirts please.
  - Diagnostics: uncertain-model; unknown tokens: tshirts.
- **shopping-157 / obvious-spelling / unnecessary-rejection**: I want wolen sweatshirts.
  - Diagnostics: uncertain-model; unknown tokens: wolen.
- **shopping-158 / obvious-spelling / unnecessary-rejection**: Show red shortss.
  - Diagnostics: uncertain-model; unknown tokens: shortss.
- **shopping-159 / obvious-spelling / unnecessary-rejection**: Please find linin trousers.
  - Diagnostics: uncertain-model; unknown tokens: linin.
- **shopping-160 / obvious-spelling / unnecessary-rejection**: Find white socsk under $31.
  - Diagnostics: uncertain-model; unknown tokens: socsk.
- **shopping-161 / material-phrasing / unnecessary-rejection**: Tops containing cotton.
  - Diagnostics: uncertain-model; unknown tokens: containing.
- **shopping-162 / material-phrasing / unnecessary-rejection**: Show shirts with wool in the fabric.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model; unknown tokens: the, fabric.
- **shopping-163 / material-phrasing / unnecessary-rejection**: Either linen or hemp trousers.
  - Diagnostics: uncertain-model; unknown tokens: either.
- **shopping-164 / material-phrasing / unnecessary-rejection**: Tops made using modal.
  - Diagnostics: uncertain-model; unknown tokens: using.
- **shopping-165 / material-phrasing / unnecessary-rejection**: Cotton-containing socks please.
  - Diagnostics: uncertain-model; unknown tokens: cotton-containing.
- **shopping-166 / material-phrasing / unnecessary-rejection**: Look for nylon-based bags.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model; unknown tokens: look, nylon-based.
- **shopping-167 / material-phrasing / unnecessary-rejection**: Tops whose fabric includes lyocell.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model; unknown tokens: whose, fabric, includes.
- **shopping-168 / material-phrasing / unnecessary-rejection**: Shorts with both cotton and spandex.
  - Diagnostics: uncertain-model; unknown tokens: both.
- **shopping-169 / material-phrasing / unnecessary-rejection**: Tees in either cotton, wool or linen.
  - Diagnostics: uncertain-model; unknown tokens: either.
- **shopping-170 / material-phrasing / unnecessary-rejection**: Bags using leather or faux leather.
  - Diagnostics: uncertain-model, conflicting-filters; unknown tokens: using.
- **shopping-171 / reordered-phrasing / unnecessary-rejection**: Below $120 is my limit for blue trousers.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model; unknown tokens: my, limit.
- **shopping-172 / reordered-phrasing / unnecessary-rejection**: For women, something in black leggings, size M.
  - Diagnostics: uncertain-model; unknown tokens: something.
- **shopping-173 / reordered-phrasing / unnecessary-rejection**: The color can be red, blue or grey; I want shirts.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model, conflicting-filters, uncertain-model; unknown tokens: the, be, ;.
- **shopping-174 / reordered-phrasing / unnecessary-rejection**: Any of socks, hats or bags will do, under $64.
  - Diagnostics: uncertain-model; unknown tokens: will.
- **shopping-175 / reordered-phrasing / unnecessary-rejection**: White socks; size L; up to $21.
  - Diagnostics: uncertain-model, uncertain-model; unknown tokens: ;.
- **shopping-176 / reordered-phrasing / unnecessary-rejection**: Gender: men. Category: pants. Color: blue.
  - Diagnostics: uncertain-model, uncertain-model, uncertain-model, uncertain-model, uncertain-model; unknown tokens: gender, :, category.
- **shopping-177 / reordered-phrasing / unnecessary-rejection**: Can you find a cotton gift for me today?
  - Diagnostics: uncertain-model; unknown tokens: today.
- **shopping-178 / reordered-phrasing / unnecessary-rejection**: Can you include unavailable black hoodies as well?
  - Diagnostics: unknown-term, uncertain-model, uncertain-model, uncertain-model; unknown tokens: unavailable, as, well.
- **shopping-179 / reordered-phrasing / unnecessary-rejection**: I only want available nylon bags.
  - Diagnostics: uncertain-model; unknown tokens: only.
- **shopping-180 / reordered-phrasing / unnecessary-rejection**: Please find a pair of pants in a 32 waist.
  - Diagnostics: uncertain-model, ambiguous-size, uncertain-model; unknown tokens: pair, waist.

## Limits

- Assistant-authored prospective targets, not human-independent labels or real-user traffic.
- Suites whose findings informed this candidate are regression checks, not independent accuracy measurements.
- Exact nonempty queries absent from the generated splits and prior fixtures recorded by each freeze audit; thematic/template overlap can remain.
- Empty/whitespace are reused API boundary controls, not independent language queries.
- Learned-only oversized input controls are scored separately by modelPreflightControl; rules have no equivalent length cap, so their acceptance on these rows is not a semantic safety failure.
- CPU/rules quality comparison only; this is not a WebGPU performance or portability benchmark.
- Catalogue match sets are derived from manually authored filters and the shared matcher, not independent human product relevance judgments.

Full expected/actual filters, spans, match counts and source hashes: report.json.
