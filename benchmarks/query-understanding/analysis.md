# First frozen evaluation: v0.4.0

The new suite shows conservative rejection rather than incorrect learned answers.
It also shows that earlier development-suite success overstated language coverage.
Targets and model were frozen before inference; no training or parser tuning was
performed in this milestone. Full rows and hashes are in
[the report](results/shopping-v1-v0.4.0/report.json).

| Cohort | Cases | Learned exact parses / correct clarification | Rules exact parses / correct clarification |
| --- | ---: | ---: | ---: |
| Existing filter concepts | 120 | 81 (67.5%) | 114 (95%) |
| Broader representable phrasing | 60 | 0 | 0 |
| Clarification expected | 70 | 70 | 68 |

The learned parser accepted **zero incorrect answers** and had no runtime failure.
Of its 39 rejections in the first cohort, rules parse 35 correctly; four are also
rejected by rules. Two other cases are parsed correctly only by the learned model.
Both material alternative and material conjunction themes pass 10/10.

## Findings

1. **A default-rules empty-intent bug needs a small fix.** `shopping-243`,
   `Please show me some.`, returns OK with an empty filter. If applied, it matches
   all available variants. This is significant because public `auto` selects rules.
   The other rules acceptance is `shopping-249`, a 129-token list: rules have no
   learned length cap, so this is a capability difference rather than an incorrect
   semantic interpretation. Keep these two findings separate.
2. **Neutral words and punctuation expose training gaps.** In the 39 first-cohort
   model rejections, `some` is unknown in 19, `thanks` in two, a period in 29 and a
   question mark in ten. These overlap. A punctuation token can be incorporated
   into a predicted semantic span or alter nearby confidence; ignoring standalone
   punctuation does not solve every case. Examples include `shopping-001`,
   `Please show me some socks, thanks.`, and `shopping-013`,
   `I need a jacket in grey.`. Both are exact under rules.
3. **Documented money vocabulary is absent from learned vocabulary.** Currency
   words/codes `dollars`, `USD` and `euros` expose misses in `shopping-022`,
   `shopping-023` and `shopping-029`. Money values remain numeric-token encoded;
   these are wording/label-boundary gaps rather than precision failures.
4. **Broader intent still needs explicit work.** Both backends reject all 60
   extension cases. This includes ordinary request phrasing, `less than`, two-sided
   price clauses, obvious spelling errors beyond explicit aliases, and material
   phrasing such as `containing cotton`. Some are new grammar; others require
   better synthetic phrasing coverage. These are desired coverage targets, not
   promises that the current grammar implements them.

## Suggested next milestone

Fix the rules empty-intent guard first, then broaden neutral-word/punctuation and
known-currency training coverage while retaining strict constraint validation.
Use separate newly generated training examples, never these targets as labels.
Keep the frozen v4 result as the baseline and treat later comparisons here as
regression results informed by this analysis. Follow that work with another fresh
suite before a new independent accuracy claim.

Compound price wording and general typo handling should be separate changes with
explicit semantics. Do not lower the confidence threshold merely to hide these
misses; unknown words can contain real constraints. Demo polish can follow after
basic language coverage improves. Performance/device checks remain separate work
in `benchmarks/performance/`.

This suite is assistant-authored and purposively balanced, not a production query
distribution. Exact-text exclusion does not establish independence from all
training concepts. Catalogue comparisons derive from expected filters and the
same matcher, not independent human product-relevance labels.

## Exact catalogue color supplement

Ten additional source-grounded named-color queries were frozen and evaluated
separately after the main run, with model/parser unchanged. Learned exact parsing
is 6/10; rules is 10/10; learned incorrect acceptance is zero. All expected filters
have available catalogue matches. The failures include neutral wording and phrase
boundaries; none of these ten color names has unknown model tokens, so this sample
does not establish performance on truly unseen color words. See
[the supplement](results/catalog-colors-v1-v0.4.0/summary.md).
