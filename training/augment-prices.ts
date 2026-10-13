import { annotate } from "./dataset.ts";
import type { Segment, Split } from "./dataset.ts";
import type { GroundedExample } from "./catalogue-dataset.ts";
import type { PriceFilter } from "../packages/core/src/types.ts";

/** Targets are built from generated money values/operators, never decoder predictions. */
export function augmentPrices(
  data: Record<Split, GroundedExample[]>,
): Record<Split, GroundedExample[]> {
  let state = 20261014;

  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  const pick = <T>(a: readonly T[]) => a[Math.floor(random() * a.length)]!;

  const out: Record<Split, GroundedExample[]> = {
    train: [],
    validation: [],
    test: [],
  };

  for (const split of Object.keys(data) as Split[])
    for (const row of data[split]) {
      out[split].push(row);
      if (!row.expected.price || row.unsupported || random() > 0.6) continue;
      const currency = pick(["USD", "EUR", "GBP"]);
      const symbol = currency === "USD" ? "$" : currency === "EUR" ? "€" : "£";

      const marker = pick([
        symbol,
        currency,
        currency === "USD"
          ? "dollars"
          : currency === "EUR"
            ? "euros"
            : "pounds",
      ]);
      const amount = () => 2000 + Math.floor(random() * 25000);
      const a = amount(),
        b = a + 1000 + Math.floor(random() * 18000);
      const money = (n: number) =>
        random() < 0.5
          ? `${marker} ${(n / 100).toFixed(2)}`
          : `${(n / 100).toFixed(2)} ${marker}`;

      const kind = Math.floor(random() * 8);

      let text: string, target: PriceFilter;
      if (kind === 0) {
        text = `${pick(["less than", "costing less than", "priced below"])} ${money(a)}`;
        target = { currency, max: { amountMinor: a, inclusive: false } };
      } else if (kind === 1) {
        text = `${pick(["more than", "costing more than", "priced above"])} ${money(a)}`;
        target = { currency, min: { amountMinor: a, inclusive: false } };
      } else if (kind === 2) {
        const min = random() < 0.4;
        text = `${pick(min ? ["no less than", "minimum price of", "with a minimum price of"] : ["no more than", "not more than", "no greater than", "maximum price of", "with a maximum price of"])} ${money(a)}`;
        target = {
          currency,
          ...(min
            ? { min: { amountMinor: a, inclusive: true } }
            : { max: { amountMinor: a, inclusive: true } }),
        };
      } else if (kind === 3) {
        text = `${pick(["", "costing ", "priced "])}${money(a)} or ${pick(["less", "below"])}`;
        target = { currency, max: { amountMinor: a, inclusive: true } };
      } else if (kind === 4) {
        text = `${pick(["", "costing ", "priced "])}${money(a)} or ${pick(["more", "above"])}`;
        target = { currency, min: { amountMinor: a, inclusive: true } };
      } else if (kind === 5) {
        text = pick([
          `priced at ${money(a)}`,
          `price ${money(a)}`,
          `costing ${money(a)}`,
          `${money(a)} exactly`,
        ]);
        target = {
          currency,
          min: { amountMinor: a, inclusive: true },
          max: { amountMinor: a, inclusive: true },
        };
      } else if (kind === 6) {
        const [intro, sep] = pick([
          ["from", "to"],
          ["from", "up to"],
          ["between", "and"],
          ["between", "-"],
          ["price", "to"],
          ["priced from", "to"],
        ]);
        text = `${intro} ${money(a)} ${sep} ${money(b)}${random() < 0.3 ? " inclusive" : ""}`;
        target = {
          currency,
          min: { amountMinor: a, inclusive: true },
          max: { amountMinor: b, inclusive: true },
        };
      } else {
        const min = pick(["over", "above", "at least"]),
          max = pick(["under", "below", "at most", "up to"]);
        const parts = [`${min} ${money(a)}`, `${max} ${money(b)}`];
        if (random() < 0.5) parts.reverse();
        text = parts.join(pick([" and ", " but "]));
        target = {
          currency,
          min: { amountMinor: a, inclusive: min === "at least" },
          max: {
            amountMinor: b,
            inclusive: ["at most", "up to"].includes(max),
          },
        };
      }

      const segments: Segment[] = [];
      for (let i = 0; i < row.tokens.length;) {
        const token = row.tokens[i]!,
          role =
            token.label === "O"
              ? undefined
              : (token.label.slice(2) as Segment["role"]);
        let end = i + 1;
        while (
          end < row.tokens.length &&
          (role
            ? row.tokens[end]!.label === `I-${role}`
            : row.tokens[end]!.label === "O")
        )
          end++;
        segments.push({
          text:
            role === "price"
              ? text
              : row.query.slice(token.start, row.tokens[end - 1]!.end),
          ...(role ? { role } : {}),
        });
        i = end;
      }

      const annotated = annotate(segments, row.template);
      if (annotated.tokens.length <= 128)
        out[split].push({
          ...row,
          ...annotated,
          expected: { ...row.expected, price: target },
        });
    }
  return out;
}
