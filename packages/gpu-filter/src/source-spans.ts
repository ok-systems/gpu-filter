import type { TokenRole, QueryAnalysis } from "../../parser-rules/src/index.ts";
import type { EcommerceFilter } from "../../core/src/types.ts";
import type { SourceSpan } from "./types.ts";

const fieldByRole: Partial<Record<TokenRole, keyof EcommerceFilter>> = {
  gift: "gift",
  material: "materials",
  category: "categories",
  gender: "genders",
  color: "colors",
  feature: "features",
  size: "sizes",
  price: "price",
  availability: "availableOnly",
};

/** Merge adjacent tokens with the same role without changing their original offsets. */
export function createSourceSpans(query: string, analysis: QueryAnalysis): SourceSpan[] {
  const spans: SourceSpan[] = [];
  for (const token of analysis.tokens) {
    const field = token.role === "material" && analysis.filters.materialsAny
      ? "materialsAny" : fieldByRole[token.role];
    const previousSpan = spans.at(-1);
    const separatedOnlyByWhitespace = previousSpan && /^\s*$/.test(query.slice(previousSpan.end, token.start));
    if (previousSpan?.role === token.role && separatedOnlyByWhitespace) {
      previousSpan.end = token.end;
      previousSpan.text = query.slice(previousSpan.start, token.end);
    } else {
      spans.push({
        start: token.start,
        end: token.end,
        text: token.text,
        role: token.role,
        ...(field ? { field } : {}),
      });
    }
  }
  return spans;
}
