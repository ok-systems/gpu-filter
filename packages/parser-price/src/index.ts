import { validateFilter } from "../../core/src/schema.ts";
import type { PriceFilter, PriceBound } from "../../core/src/types.ts";
export const currencies: Record<string, string> = {
  $: "USD",
  usd: "USD",
  dollar: "USD",
  dollars: "USD",
  "€": "EUR",
  eur: "EUR",
  euro: "EUR",
  euros: "EUR",
  "£": "GBP",
  gbp: "GBP",
  pound: "GBP",
  pounds: "GBP",
};
const prefixes: [string, "min" | "max" | "exact", boolean][] = [
  ["no more than", "max", true],
  ["not more than", "max", true],
  ["no greater than", "max", true],
  ["no less than", "min", true],
  ["with a maximum price of", "max", true],
  ["with a minimum price of", "min", true],
  ["maximum price of", "max", true],
  ["minimum price of", "min", true],
  ["less than", "max", false],
  ["cheaper than", "max", false],
  ["more than", "min", false],
  ["greater than", "min", false],
  ["at most", "max", true],
  ["up to", "max", true],
  ["at least", "min", true],
  ["under", "max", false],
  ["below", "max", false],
  ["over", "min", false],
  ["above", "min", false],
  ["exactly", "exact", true],
  ["priced at", "exact", true],
];
interface PartialPrice {
  currency?: string;
  min?: PriceBound;
  max?: PriceBound;
}

/** Merge complementary price bounds only when their currencies and directions agree. */
function combine(a: PartialPrice, b: PartialPrice): PartialPrice | undefined {
  if (
    (a.currency && b.currency && a.currency !== b.currency) ||
    (a.min && b.min) ||
    (a.max && b.max)
  ) {
    return;
  }
  return { ...a, ...b, currency: a.currency ?? b.currency };
}

/** Read a complete price expression into exact bounds in integer cents. */
export function decodePrice(
  words: readonly string[],
  defaultCurrency = "USD",
): PriceFilter | undefined {
  let i = 0;

  /** Check whether the next tokens match a phrase without consuming them. */
  const at = (phrase: string) => phrase.split(" ").every((w, j) => words[i + j] === w);

  /** Advance past a phrase only when all its tokens match. */
  const consume = (phrase: string) => {
    if (!at(phrase)) {
      return false;
    }
    i += phrase.split(" ").length;
    return true;
  };

  /** Read an amount and optional currency without losing cent precision. */
  function money(): { amountMinor: number; currency?: string } | undefined {
    let currency = currencies[words[i] ?? ""];
    if (currency) {
      i++;
    }
    const raw = words[i++];
    if (!raw || !/^\d+(?:,\d{3})*(?:\.\d{1,2})?$/.test(raw)) {
      return;
    }
    const [whole, fraction = ""] = raw.replaceAll(",", "").split(".");
    const amountMinor = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    if (!Number.isSafeInteger(amountMinor)) {
      return;
    }
    const suffix = currencies[words[i] ?? ""];
    if (suffix) {
      i++;
      if (currency && currency !== suffix) {
        return;
      }
      currency = suffix;
    }
    return { amountMinor, currency };
  }

  /** Read one comparison, exact amount or two-sided price range. */
  function clause(): PartialPrice | undefined {
    const introduced = consume("costing") || consume("priced") || consume("price");
    if (consume("between") || consume("from")) {
      const a = money();
      if (!a || !(consume("and") || consume("to") || consume("up to") || consume("-"))) {
        return;
      }
      const b = money();
      if (!b || (a.currency && b.currency && a.currency !== b.currency)) {
        return;
      }
      consume("inclusive");
      return {
        currency: a.currency ?? b.currency,
        min: { amountMinor: a.amountMinor, inclusive: true },
        max: { amountMinor: b.amountMinor, inclusive: true },
      };
    }
    // 'priced at' becomes 'at' after the optional 'priced' introduction.
    let op = prefixes.find(([text]) => at(text));
    if (!op && words[i] === "at") {
      op = ["at", "exact", true];
    }
    if (op) {
      i += op[0].split(" ").length;
      const m = money();
      if (!m) {
        return;
      }
      const bound = { amountMinor: m.amountMinor, inclusive: op[2] };
      return {
        currency: m.currency,
        ...(op[1] !== "max" ? { min: bound } : {}),
        ...(op[1] !== "min" ? { max: bound } : {}),
      };
    }
    const m = money();
    if (!m) {
      return;
    }
    if (introduced && (consume("to") || consume("-"))) {
      const b = money();
      if (!b || (m.currency && b.currency && m.currency !== b.currency)) {
        return;
      }
      consume("inclusive");
      return {
        currency: m.currency ?? b.currency,
        min: { amountMinor: m.amountMinor, inclusive: true },
        max: { amountMinor: b.amountMinor, inclusive: true },
      };
    }
    let direction: "min" | "max" | "exact";
    if (consume("or less") || consume("or below")) {
      direction = "max";
    } else if (consume("or more") || consume("or above")) {
      direction = "min";
    } else if (consume("exactly") || (introduced && i === words.length)) {
      direction = "exact";
    } else {
      return;
    }
    const bound = { amountMinor: m.amountMinor, inclusive: true };
    return {
      currency: m.currency,
      ...(direction !== "max" ? { min: bound } : {}),
      ...(direction !== "min" ? { max: bound } : {}),
    };
  }
  let value = clause();
  if (!value) {
    return;
  }
  if (i < words.length) {
    if (!(consume("and") || consume("but"))) {
      return;
    }
    const b = clause();
    if (!b) {
      return;
    }
    value = combine(value, b);
    if (!value) {
      return;
    }
  }
  if (i !== words.length) {
    return;
  }
  const result = { ...value, currency: value.currency ?? defaultCurrency };
  try {
    validateFilter({ price: result });
    return result;
  } catch {
    return;
  }
}

/** Find the longest valid price expression at each matching token position. */
export function findPriceSpans(
  words: readonly string[],
): { start: number; end: number; price: PriceFilter }[] {
  const spans = [];
  for (let start = 0; start < words.length; start++) {
    let match: { start: number; end: number; price: PriceFilter } | undefined;
    for (let end = start + 1; end <= Math.min(words.length, start + 32); end++) {
      const price = decodePrice(words.slice(start, end));
      if (price) {
        match = { start, end, price };
      }
    }
    if (match) {
      spans.push(match);
      start = match.end - 1;
    }
  }
  return spans;
}
