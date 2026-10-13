# Price grammar and training

Reusable value parsing lives in `packages/parser-price/`; it identifies no learned
facets and performs no inference. Rules identify price spans through that grammar.
The learned decoder invokes it only on model-predicted, confident price spans.
No rules parser is called by learned inference and the threshold stays 0.8.

Supported value forms include under/below/less than, over/above/more than,
at most/up to/no more than/not more than, at least/no less than, explicit minimum/
maximum price, priced at, money exactly, money or less/more, and inclusive from/to
or between ranges. `costing`/`priced` can introduce an explicit comparison.
Currency symbols, codes and names can prefix or suffix money.

Two complementary bounds can join with `and` or `but`, in either order. Lower
and upper inclusivity follow the actual operator. Bare endpoint currency inherits
an explicit currency from the other endpoint, otherwise the configured default.
Mixed currencies, unsafe integer cents, more than two decimal places, reversed
or empty explicit ranges, duplicated bound directions and price OR are rejected.
Unconnected repeated price clauses still conflict. There is no currency conversion.

`or less` and comparison negation are permitted only inside a complete, validated
price expression. `not black`, `no wool`, and OR across price or product clauses
remain unsupported. Currency codes followed directly by a dash and number are
separated by the tokenizer, preserving original UTF-16 offsets. This fixes packed
currency ranges without changing a negative price into a positive one.

`training/augment-prices.ts` builds target bounds from generated amounts and
operators before annotation. The consolidated generator adds neutral `for`
contexts around gender/price spans and request endings. See [training](README.md)
for the preserved source lineage, seeds and reproduction checks.

The historical first price candidate is recorded in evaluation provenance. Its
first price suite scored 38/40 exact parses and 20/20 correct clarification, but
some earlier neutral-word cases regressed. V6.1 separately adds neutral `for`
contexts around gender/price spans and request endings, with seed 20261015.
These corrections are informed by earlier evaluations; subsequent use of those
suites is regression testing. A separate prices-v2 suite is frozen before v6.1
inference for a new prospective check. All targets are assistant-authored.

```sh
npm run generate:training -- --fresh
npm run train:model
npm run test:model
npm run check
npm run build
npm run benchmark:queries -- --suite=prices --gate-acceptance
npm run benchmark:queries -- --suite=prices-original --candidate=0.6.1 --gate-acceptance
npm run benchmark:queries -- --candidate=0.6.1 --gate-acceptance
npm run benchmark:queries -- --suite=phrasing --candidate=0.6.1 --gate-acceptance
```

Training targets/generated files, model exports, benchmark targets/results and
app assets remain in separate directories. Broader request vocabulary, general
spelling correction, negation/grouped logic, subjective budgets, and exact fabric
composition remain outside this milestone. These checks are not GPU timing or
portability benchmarks.
