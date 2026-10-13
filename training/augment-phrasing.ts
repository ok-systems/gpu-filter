import { annotate } from "./dataset.ts";
import type { Segment, Split } from "./dataset.ts";
import type { GroundedExample } from "./catalogue-dataset.ts";

/** Augment independently annotated v4 training examples, never evaluation targets. */
export function augmentPhrasing(
  data: Record<Split, GroundedExample[]>,
): Record<Split, GroundedExample[]> {
  let state = 20261013;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const pick = <T>(a: readonly T[]) => a[Math.floor(random() * a.length)]!;
  const currencies: Record<string, string[]> = {
    USD: ["$", "USD", "usd", "dollar", "dollars"],
    EUR: ["€", "EUR", "eur", "euro", "euros"],
    GBP: ["£", "GBP", "gbp", "pound", "pounds"],
  };
  const result: Record<Split, GroundedExample[]> = {
    train: [],
    validation: [],
    test: [],
  };
  for (const split of Object.keys(data) as Split[])
    for (const example of data[split]) {
      result[split].push(example);
      const segments: Segment[] = [];
      for (let i = 0; i < example.tokens.length;) {
        const token = example.tokens[i]!;
        const role =
          token.label === "O"
            ? undefined
            : (token.label.slice(2) as Segment["role"]);
        let end = i + 1;
        while (
          end < example.tokens.length &&
          (role
            ? example.tokens[end]!.label === `I-${role}`
            : example.tokens[end]!.label === "O")
        )
          end++;
        let text = example.query.slice(
          token.start,
          example.tokens[end - 1]!.end,
        );
        if (role === "price" && example.expected.price) {
          const currency = example.expected.price.currency;
          // Normalize all explicit money markers, then vary prefix/suffix consistently.
          const symbol =
            currency === "USD" ? "$" : currency === "EUR" ? "€" : "£";
          const marker = pick(currencies[currency]!);
          const suffix = random() < 0.5;
          text = text.replace(/[$€£]\s*(\d+(?:\.\d+)?)/g, (_, n: string) =>
            suffix ? `${n} ${marker}` : `${marker} ${n}`,
          );
          if (!text.includes(marker) && !text.includes(symbol))
            throw Error("Price augmentation lost currency");
        }
        segments.push({ text, ...(role ? { role } : {}) });
        i = end;
      }
      if (!segments.length) continue;
      segments.unshift({
        text: pick([
          "please show me some",
          "could you find a few",
          "can I get any",
          "hey can you find some",
          "please find me",
          "I would like some",
          "do you have any",
          "I need a few",
        ]),
      });
      segments.push({
        text: pick([
          ".",
          "?",
          "!",
          ", thanks.",
          ", please!",
          ", thanks?",
          "please.",
        ]),
      });
      // Commas between unlike facet spans cannot change facet-list Boolean scope.
      for (let i = segments.length - 2; i > 0; i--) {
        if (
          random() < 0.1 &&
          segments[i]!.role &&
          segments[i - 1]!.role &&
          segments[i]!.role !== segments[i - 1]!.role
        )
          segments.splice(i, 0, { text: "," });
      }
      const annotated = annotate(segments, example.template);
      if (annotated.tokens.length > 128) continue;
      result[split].push({ ...example, ...annotated });
    }
  return result;
}
