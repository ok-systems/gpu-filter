import { decodePrice, findPriceSpans, currencies } from "../../parser-price/src/index.ts";
import { validateFilter } from "../../core/src/schema.ts";
import type {
  Category,
  ColorFilter,
  EcommerceFilter,
  Feature,
  Material,
  Gender,
  ParseResult,
  QueryIssue,
} from "../../core/src/types.ts";
import { facetLists } from "./facet-lists.ts";
import { tokenize } from "../../tokenizer/src/index.ts";
import type { Token } from "../../tokenizer/src/index.ts";
import {
  categoryAliases,
  colorGroupAliases,
  featureAliases,
  giftAliases,
  materialAliases,
  filler,
  genderAliases,
  sizeAliases,
} from "./lexicon.ts";

export type TokenRole =
  | "gift"
  | "material"
  | "category"
  | "gender"
  | "color"
  | "feature"
  | "size"
  | "price"
  | "availability"
  | "ignored"
  | "issue"
  | "unknown";
export interface AnalyzedToken extends Token {
  role: TokenRole;
}
export interface QueryAnalysis extends ParseResult {
  tokens: AnalyzedToken[];
  issueSpans: { start: number; end: number }[];
}
export interface RulesOptions {
  defaultCurrency?: "USD" | "EUR" | "GBP";

  /** Inject catalog vocabulary; no product data or source-specific imports here. */
  namedColors?: readonly string[];
}
interface Entry {
  words: string[];
  role: "gift" | "material" | "category" | "gender" | "color" | "feature" | "size";
  value: string | ColorFilter;
}

/** Remove repeated values while preserving their order. */
const unique = <T>(values: T[]): T[] => [...new Set(values)];

/** Create a rules parser with the requested currency and named-color vocabulary. */
export function createRulesParser(options: RulesOptions = {}) {
  const defaultCurrency = options.defaultCurrency ?? "USD";
  if (!["USD", "EUR", "GBP"].includes(defaultCurrency)) {
    throw new TypeError("Unsupported default currency");
  }
  const lexicon: Entry[] = [];

  /** Add normalized aliases for one canonical facet value. */
  function add(role: Entry["role"], value: Entry["value"], aliases: readonly string[]) {
    for (const alias of aliases) {
      lexicon.push({ role, value, words: tokenize(alias).map((t) => t.normalized) });
    }
  }
  add("gift", "gift", giftAliases);
  for (const [v, aliases] of materialAliases) {
    add("material", v, aliases);
  }
  for (const [v, aliases] of categoryAliases) {
    add("category", v, aliases);
  }
  for (const [v, aliases] of genderAliases) {
    add("gender", v, aliases);
  }
  for (const [v, aliases] of featureAliases) {
    add("feature", v, aliases);
  }
  for (const [v, aliases] of colorGroupAliases) {
    add("color", { kind: "group", value: v }, aliases);
  }
  for (const color of options.namedColors ?? []) {
    // Single-word broad groups retain group semantics, not exact-name semantics.
    if (!colorGroupAliases.some(([, aliases]) => aliases.includes(color.toLowerCase()))) {
      add("color", { kind: "name", value: color }, [color]);
    }
  }
  for (const [v, aliases] of sizeAliases) {
    add("size", v, aliases);
  }
  lexicon.sort((a, b) => b.words.length - a.words.length);

  /** Identify query facets, build filters and retain source spans for any issues. */
  function analyze(query: string): QueryAnalysis {
    const tokens: AnalyzedToken[] = tokenize(query).map((t) => ({ ...t, role: "unknown" }));
    if (!tokens.length) {
      return {
        filters: {},
        issues: [{ code: "unknown-term", phrase: query }],
        tokens,
        issueSpans: [{ start: 0, end: query.length }],
      };
    }
    const f: EcommerceFilter = {};
    const issues: (QueryIssue & { position: number; end: number })[] = [];

    /** Read the normalized word at a token position. */
    const word = (i: number) => tokens[i]?.normalized;

    /** Check whether a token still needs to be interpreted. */
    const open = (i: number) => tokens[i]?.role === "unknown";

    /** Read the original text covered by a token range. */
    const phrase = (start: number, end: number) =>
      query.slice(tokens[start]!.start, tokens[end - 1]!.end);

    /** Assign a role to each token in a range. */
    function mark(start: number, end: number, role: TokenRole) {
      for (let i = start; i < end; i++) {
        tokens[i]!.role = role;
      }
    }

    /** Record an issue and prevent its tokens from being interpreted as valid facets. */
    function issue(code: QueryIssue["code"], start: number, end: number) {
      issues.push({
        code,
        phrase: phrase(start, end),
        position: tokens[start]!.start,
        end: tokens[end - 1]!.end,
      });
      mark(start, end, "issue");
    }

    /** Find the longest alias matching the unassigned tokens at this position. */
    function entryAt(i: number): Entry | undefined {
      return lexicon.find((e) => e.words.every((w, j) => open(i + j) && word(i + j) === w));
    }
    const shoeQuery = tokens.some((_, i) => {
      const e = entryAt(i);
      return e?.role === "category" && e.value === "shoes";
    });
    const identified = [];
    for (let i = 0; i < tokens.length;) {
      const e = entryAt(i);
      if (e) {
        identified.push({ start: i, end: i + e.words.length, role: e.role });
        i += e.words.length;
      } else {
        i++;
      }
    }
    const lists = facetLists(
      tokens.map((t) => t.normalized),
      identified,
    );

    /** Find the facet list containing the span at this token position. */
    const listAt = (i: number) => lists.find((g) => g.spans.some((s) => s.start === i));
    const allowedOr = new Set(lists.filter((g) => !g.mixed).flatMap((g) => g.connectors));
    for (const group of lists) {
      const role = group.spans[0]!.role;
      if (
        group.mixed ||
        (group.mode === "any" &&
          identified.filter((s) => s.role === role).length !== group.spans.length)
      ) {
        issue("conflicting-filters", group.spans[0]!.start, group.spans.at(-1)!.end);
      }
    }
    const prices = findPriceSpans(tokens.map((t) => t.normalized));

    /** Check whether a token belongs to an identified price expression. */
    const priceToken = (i: number) => prices.some((s) => s.start <= i && i < s.end);
    // Unsupported clauses are masked before extracting positive facets.
    for (let i = 0; i < tokens.length; i++) {
      if (word(i) !== "or" || priceToken(i)) {
        continue;
      }
      const left = lexicon.find((e) =>
        e.words.every((w, j) => open(i - e.words.length + j) && word(i - e.words.length + j) === w),
      );
      const right = entryAt(i + 1);
      if (allowedOr.has(i)) {
        mark(i, i + 1, "ignored");
        continue;
      }
      issue(
        "unsupported-or",
        left ? i - left.words.length : Math.max(0, i - 1),
        right ? i + 1 + right.words.length : Math.min(tokens.length, i + 2),
      );
    }
    for (let i = 0; i < tokens.length; i++) {
      if (!open(i) || priceToken(i)) {
        continue;
      }
      if (["not", "without", "aren't", "isn't", "no", "excluding", "except"].includes(word(i)!)) {
        const e = entryAt(i + 1);
        issue(
          "unsupported-negation",
          i,
          e ? i + 1 + e.words.length : Math.min(tokens.length, i + 2),
        );
      }
      if (["cheap", "affordable", "budget", "expensive", "medium-priced"].includes(word(i)!)) {
        issue("subjective-price", i, i + 1);
      }
    }
    const conversion = tokens.findIndex((t) => t.normalized === "convert");
    if (conversion >= 0) {
      issues.push({
        code: "unsupported-currency-conversion",
        phrase: phrase(conversion, tokens.length),
        position: tokens[conversion]!.start,
        end: tokens.at(-1)!.end,
      });
      for (let i = conversion; i < tokens.length; i++) {
        if (["convert", "price", "prices", "to"].includes(word(i)!) || currencies[word(i)!]) {
          mark(i, i + 1, "issue");
        }
      }
    }
    // Full price spans are identified by the shared value grammar before facets.
    for (const span of prices) {
      if (!tokens.slice(span.start, span.end).every((t) => t.role === "unknown")) {
        continue;
      }
      const candidate = decodePrice(
        tokens.slice(span.start, span.end).map((t) => t.normalized),
        defaultCurrency,
      )!;
      if (f.price) {
        issue("conflicting-filters", span.start, span.end);
      } else {
        f.price = candidate;
        mark(span.start, span.end, "price");
      }
    }
    for (let i = 0; i < tokens.length; i++) {
      if (
        open(i) &&
        (["under", "below", "over", "above", "between", "exactly"].includes(word(i)!) ||
          (word(i) === "from" &&
            (!!currencies[word(i + 1) ?? ""] || /^\d/.test(word(i + 1) ?? ""))))
      ) {
        issue("invalid-price", i, Math.min(tokens.length, i + 2));
      }
    }
    for (let i = 0; i < tokens.length; i++) {
      if (!open(i)) {
        continue;
      }
      if (word(i) === "sold-out" || (word(i) === "sold" && word(i + 1) === "out")) {
        const end = i + (word(i) === "sold-out" ? 1 : 2);
        if (tokens.some((t) => ["too", "include", "including"].includes(t.normalized))) {
          f.availableOnly = false;
          mark(i, end, "availability");
        } else {
          issue("unknown-term", i, end);
        }
        continue;
      }
      if (word(i) === "size") {
        const e = entryAt(i + 1);
        if (e?.role === "size") {
          if (f.sizes?.some((s) => s !== e.value)) {
            issue("conflicting-filters", i, i + 1 + e.words.length);
          } else {
            f.sizes = unique([...(f.sizes ?? []), e.value as string]);
            mark(i, i + 1 + e.words.length, "size");
          }
          continue;
        }
        const numeric = word(i + 1);
        if (numeric && /^\d+$/.test(numeric)) {
          // The initial numeric-size contract covers clothing waist sizes, not shoe systems.
          if (shoeQuery || Number(numeric) < 20 || Number(numeric) > 60) {
            issue("ambiguous-size", i, i + 2);
          } else if (f.sizes?.some((s) => s !== numeric)) {
            issue("conflicting-filters", i, i + 2);
          } else {
            f.sizes = unique([...(f.sizes ?? []), numeric]);
            mark(i, i + 2, "size");
          }
          continue;
        }
        issue("ambiguous-size", i, Math.min(tokens.length, i + 2));
        continue;
      }
      const e = entryAt(i);
      if (e) {
        const previous =
          e.role === "category" && listAt(i)?.mode !== "any"
            ? f.categories
            : e.role === "gender"
              ? f.genders
              : e.role === "size"
                ? f.sizes
                : undefined;
        if (
          previous?.some((v) => v !== e.value) ||
          (e.role === "color" &&
            f.colors?.some((c) => JSON.stringify(c) !== JSON.stringify(e.value)) &&
            listAt(i)?.mode !== "any")
        ) {
          issue("conflicting-filters", i, i + e.words.length);
          continue;
        }
        if (e.role === "gift") {
          f.gift = true;
        }
        if (e.role === "material") {
          const field = listAt(i)?.mode === "any" ? "materialsAny" : "materials";
          f[field] = unique([...(f[field] ?? []), e.value as Material]);
        }
        if (e.role === "category") {
          f.categories = unique([...(f.categories ?? []), e.value as Category]);
        }
        if (e.role === "gender") {
          f.genders = unique([...(f.genders ?? []), e.value as Gender]);
        }
        if (e.role === "feature") {
          f.features = unique([...(f.features ?? []), e.value as Feature]);
        }
        if (e.role === "size") {
          f.sizes = unique([...(f.sizes ?? []), e.value as string]);
        }
        if (e.role === "color") {
          const color = e.value as ColorFilter;
          if (!f.colors?.some((c) => c.kind === color.kind && c.value === color.value)) {
            f.colors = [...(f.colors ?? []), color];
          }
        }
        mark(i, i + e.words.length, e.role);
        continue;
      }
      if (filler.has(word(i)!) || /^[.,!?]$/.test(word(i)!)) {
        mark(i, i + 1, "ignored");
      }
    }
    // Group contiguous unrecognized tokens into a single, original-text issue.
    for (let i = 0; i < tokens.length; i++) {
      if (!open(i)) {
        continue;
      }
      let end = i + 1;
      while (end < tokens.length && open(end)) {
        end++;
      }
      issue("unknown-term", i, end);
    }
    if (!Object.keys(f).length && !issues.length) {
      issue("unknown-term", 0, tokens.length);
    }
    issues.sort((a, b) => a.position - b.position);
    return {
      filters: validateFilter(f),
      issues: issues.map(({ code, phrase }) => ({ code, phrase })),
      tokens,
      issueSpans: issues.map((i) => ({ start: i.position, end: i.end })),
    };
  }
  return {
    analyze,

    /** Return filters and issues without the detailed token annotations. */
    parse(query: string): ParseResult {
      const { filters, issues } = analyze(query);
      return { filters, issues };
    },
  };
}
