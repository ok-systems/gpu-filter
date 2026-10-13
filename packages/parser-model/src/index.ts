import { decodePrice } from "../../parser-price/src/index.ts";
import { validateFilter } from "../../core/src/schema.ts";
import type {
  Category,
  ColorFilter,
  EcommerceFilter,
  Feature,
  Material,
  Gender,
  QueryIssue,
} from "../../core/src/types.ts";
import type { Prediction } from "../../model-shared/src/index.ts";
import type { QueryAnalysis, RulesOptions, TokenRole } from "../../parser-rules/src/index.ts";
import {
  categoryAliases,
  colorGroupAliases,
  featureAliases,
  giftAliases,
  materialAliases,
  filler,
  genderAliases,
  sizeAliases,
} from "../../parser-rules/src/lexicon.ts";
import { facetLists } from "../../parser-rules/src/facet-lists.ts";
import { tokenize } from "../../tokenizer/src/index.ts";

/** Normalize an alias into the same token form used by queries. */
const key = (value: string) =>
  tokenize(value)
    .map((t) => t.normalized)
    .join(" ");
const noise = new Set([
  ...filler,
  "hey",
  "can",
  "you",
  "thanks",
  "products",
  "items",
  "options",
  "made",
  "from",
]);
const threshold = 0.8;

export { decodePrice } from "../../parser-price/src/index.ts";

/** Turn confident model spans into validated filters and flag unsupported requests. */
export function decodePredictions(
  query: string,
  predictions: readonly Prediction[],
  options: RulesOptions = {},
): QueryAnalysis {
  const source = tokenize(query);
  if (
    source.length !== predictions.length ||
    source.some((t, i) => {
      const p = predictions[i]!;
      return (
        t.text !== p.text || t.normalized !== p.normalized || t.start !== p.start || t.end !== p.end
      );
    })
  ) {
    throw new Error("Model predictions do not cover the original query");
  }
  const defaultCurrency = options.defaultCurrency ?? "USD";
  if (!["USD", "EUR", "GBP"].includes(defaultCurrency)) {
    throw new TypeError("Unsupported default currency");
  }
  const tokens = predictions.map((t) => ({
    text: t.text,
    normalized: t.normalized,
    start: t.start,
    end: t.end,
    role: (t.label === "O"
      ? "ignored"
      : t.label.slice(2) === "unsupported"
        ? "issue"
        : t.label.slice(2)) as TokenRole,
  }));
  const f: EcommerceFilter = {};
  const problems: { code: QueryIssue["code"]; phrase: string; start: number; end: number }[] = [];

  /** Record an issue with its original text offsets and mark the affected tokens. */
  function issue(code: QueryIssue["code"], start: number, end: number) {
    const a = tokens[start]?.start ?? 0,
      b = tokens[end - 1]?.end ?? query.length;
    if (!problems.some((p) => p.code === code && p.start === a && p.end === b)) {
      problems.push({ code, phrase: query.slice(a, b), start: a, end: b });
    }
    for (let i = start; i < end; i++) {
      tokens[i]!.role = "issue";
    }
  }

  /** Return the validated filters and issues in source order. */
  function finish(): QueryAnalysis {
    problems.sort((a, b) => a.start - b.start || a.end - b.end);
    return {
      filters: validateFilter(f),
      tokens,
      issues: problems.map(({ code, phrase }) => ({ code, phrase })),
      issueSpans: problems.map(({ start, end }) => ({ start, end })),
    };
  }
  if (!tokens.length) {
    issue("unknown-term", 0, 0);
    return finish();
  }
  const predictedSpans = predictions.flatMap((p, i) => {
    if (!p.label.startsWith("B-")) {
      return [];
    }
    const role = p.label.slice(2);
    let end = i + 1;
    while (predictions[end]?.label === `I-${role}`) {
      end++;
    }
    return [{ start: i, end, role }];
  });
  const lists = facetLists(
    predictions.map((p) => p.normalized),
    predictedSpans,
  );

  /** Find the facet list containing the span at this token position. */
  const listAt = (i: number) => lists.find((g) => g.spans.some((s) => s.start === i));
  const allowedOr = new Set(lists.filter((g) => !g.mixed).flatMap((g) => g.connectors));
  for (const group of lists) {
    if (
      group.mixed ||
      (group.mode === "any" &&
        predictedSpans.filter((s) => s.role === group.spans[0]!.role).length !== group.spans.length)
    ) {
      issue("conflicting-filters", group.spans[0]!.start, group.spans.at(-1)!.end);
    }
  }
  const validPrices = predictedSpans.filter(
    (s) =>
      s.role === "price" &&
      predictions
        .slice(s.start, s.end)
        .every(
          (p) => p.tokenId !== 1 && Number.isFinite(p.confidence) && p.confidence >= threshold,
        ) &&
      decodePrice(
        predictions.slice(s.start, s.end).map((p) => p.normalized),
        defaultCurrency,
      ),
  );

  /** Check whether a token belongs to a confident, valid price span. */
  const priceToken = (i: number) => validPrices.some((s) => s.start <= i && i < s.end);
  // Unsupported operators are explicit global guards, independent of model confidence/labels.
  let globalRejection = false;
  tokens.forEach((t, i) => {
    if (
      ["not", "without", "aren't", "isn't", "no", "excluding", "except"].includes(t.normalized) &&
      !priceToken(i)
    ) {
      issue("unsupported-negation", i, tokens.length);
      globalRejection = true;
    }
    if (t.normalized === "or" && !allowedOr.has(i) && !priceToken(i)) {
      issue("unsupported-or", Math.max(0, i - 1), tokens.length);
      globalRejection = true;
    }
    if (t.normalized === "convert") {
      issue("unsupported-currency-conversion", i, tokens.length);
      globalRejection = true;
    }
    if (["cheap", "affordable", "budget", "expensive", "medium-priced"].includes(t.normalized)) {
      issue("subjective-price", i, i + 1);
    }
  });
  if (globalRejection) {
    return finish();
  }
  const table = new Map<string, Map<string, string | ColorFilter>>();

  /** Build a lookup from normalized aliases to canonical facet values. */
  function aliases(role: string, entries: readonly [string, string[]][]) {
    table.set(
      role,
      new Map(
        entries.flatMap(([value, words]) => words.map((word) => [key(word), value] as const)),
      ),
    );
  }
  aliases("gift", [["gift", giftAliases]]);
  aliases("material", materialAliases);
  aliases("category", categoryAliases);
  aliases("gender", genderAliases);
  aliases("size", sizeAliases);
  aliases("feature", featureAliases);
  const colors = new Map<string, string | ColorFilter>(
    colorGroupAliases.flatMap(([value, words]) =>
      words.map((word) => [key(word), { kind: "group" as const, value }] as const),
    ),
  );
  for (const color of options.namedColors ?? []) {
    if (!colors.has(key(color))) {
      colors.set(key(color), { kind: "name", value: color });
    }
  }
  table.set("color", colors);
  const knownFacetWords = new Set(
    [...table.values()].flatMap((entries) =>
      [...entries.keys()].flatMap((value) => value.split(" ")),
    ),
  );

  /** Keep one facet value and report conflicting repeated values. */
  const scalar = <T>(
    previous: T[] | undefined,
    value: T,
    start: number,
    end: number,
  ): T[] | undefined => {
    if (previous?.some((v) => JSON.stringify(v) !== JSON.stringify(value))) {
      issue("conflicting-filters", start, end);
      return previous;
    }
    return previous ?? [value];
  };
  let priceStart: number | undefined,
    priceEnd = 0;
  for (let i = 0; i < predictions.length;) {
    const prediction = predictions[i]!;
    if (problems.some((p) => p.start <= prediction.start && p.end >= prediction.end)) {
      i++;
      continue;
    }
    if (/^[.,!?]$/.test(prediction.normalized)) {
      tokens[i]!.role = "ignored";
      i++;
      continue;
    }
    if (
      prediction.tokenId === 1 ||
      !Number.isFinite(prediction.confidence) ||
      prediction.confidence < threshold
    ) {
      issue("uncertain-model", i, i + 1);
      i++;
      continue;
    }
    if (prediction.normalized === "or") {
      tokens[i]!.role = "ignored";
      i++;
      continue;
    }
    if (prediction.label === "O") {
      const word = prediction.normalized;
      if (word === "size") {
        if (!predictions[i + 1]?.label.endsWith("size")) {
          issue("ambiguous-size", i, Math.min(tokens.length, i + 2));
        }
      } else if (
        !noise.has(word) ||
        (knownFacetWords.has(word) && !["a", "for", "with", "in", "made"].includes(word))
      ) {
        if (!/^[.,!?]$/.test(word)) {
          issue("unknown-term", i, i + 1);
        }
      }
      i++;
      continue;
    }
    const role = prediction.label.slice(2);
    let end = i + 1;
    while (predictions[end]?.label === `I-${role}`) {
      end++;
    }
    if (
      !prediction.label.startsWith("B-") ||
      predictions
        .slice(i, end)
        .some((p) => p.tokenId === 1 || !Number.isFinite(p.confidence) || p.confidence < threshold)
    ) {
      issue("uncertain-model", i, end);
      i = end;
      continue;
    }
    const words = predictions.slice(i, end).map((p) => p.normalized);
    const phraseKey = words.join(" ");
    if (role === "unsupported") {
      if (
        !problems.some((p) => p.start <= prediction.start && p.end >= predictions[end - 1]!.end)
      ) {
        issue("unknown-term", i, end);
      }
    } else if (role === "price") {
      const price = decodePrice(words, defaultCurrency);
      if (!price) {
        issue("invalid-price", i, end);
      } else if (f.price) {
        const gap = predictions
          .slice(priceEnd, i)
          .map((p) => p.normalized)
          .join(" ");
        const combined =
          priceStart !== undefined && ["and", "but"].includes(gap)
            ? decodePrice(
                predictions.slice(priceStart, end).map((p) => p.normalized),
                defaultCurrency,
              )
            : undefined;
        if (combined) {
          f.price = combined;
          priceEnd = end;
        } else {
          issue("conflicting-filters", i, end);
        }
      } else {
        f.price = price;
        priceStart = i;
        priceEnd = end;
      }
    } else if (role === "availability") {
      const value = ["available", "in stock"].includes(phraseKey)
        ? true
        : ["include sold out too", "include sold-out", "include sold out"].includes(phraseKey) ||
            (["sold-out", "sold out"].includes(phraseKey) &&
              predictions.some((p) => ["too", "include", "including"].includes(p.normalized)))
          ? false
          : undefined;
      if (value === undefined) {
        issue("unknown-term", i, end);
      } else if (f.availableOnly !== undefined && f.availableOnly !== value) {
        issue("conflicting-filters", i, end);
      } else {
        f.availableOnly = value;
      }
    } else {
      const value = table.get(role)?.get(phraseKey);
      if (role === "size" && /^\d+$/.test(phraseKey)) {
        if (
          predictions[i - 1]?.normalized !== "size" ||
          Number(phraseKey) < 20 ||
          Number(phraseKey) > 60
        ) {
          issue("ambiguous-size", i, end);
        } else {
          f.sizes = scalar(f.sizes, phraseKey, i, end);
        }
      } else if (value === undefined) {
        issue(role === "size" ? "ambiguous-size" : "unknown-term", i, end);
      } else if (role === "gift") {
        f.gift = true;
      } else if (role === "material") {
        const field = listAt(i)?.mode === "any" ? "materialsAny" : "materials";
        if (
          field === "materialsAny" &&
          lists.filter((g) => g.spans[0]!.role === "material" && g.mode === "any").length > 1
        ) {
          issue("conflicting-filters", i, end);
        } else {
          f[field] = [...new Set([...(f[field] ?? []), value as Material])];
        }
      } else if (role === "category") {
        if (listAt(i)?.mode === "any") {
          f.categories = [...new Set([...(f.categories ?? []), value as Category])];
        } else {
          f.categories = scalar(f.categories, value as Category, i, end);
        }
      } else if (role === "gender") {
        f.genders = scalar(f.genders, value as Gender, i, end);
      } else if (role === "color") {
        if (listAt(i)?.mode === "any") {
          const color = value as ColorFilter;
          if (!f.colors?.some((c) => c.kind === color.kind && c.value === color.value)) {
            f.colors = [...(f.colors ?? []), color];
          }
        } else {
          f.colors = scalar(f.colors, value as ColorFilter, i, end);
        }
      } else if (role === "size") {
        f.sizes = scalar(f.sizes, value as string, i, end);
      } else if (role === "feature") {
        f.features = [...new Set([...(f.features ?? []), value as Feature])];
      } else {
        issue("unknown-term", i, end);
      }
    }
    i = end;
  }
  if (f.categories?.includes("shoes") && f.sizes?.some((size) => /^\d+$/.test(size))) {
    const i = predictions.findIndex((p) => p.label.endsWith("size"));
    issue("ambiguous-size", i, i + 1);
    delete f.sizes;
  }
  if (!Object.keys(f).length && !problems.length) {
    issue("unknown-term", 0, tokens.length);
  }
  return finish();
}
