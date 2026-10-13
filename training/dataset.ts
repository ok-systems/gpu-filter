import { tokenize } from "../packages/tokenizer/src/index.ts";

export const roles = ["category", "gender", "color", "size", "feature", "price", "availability", "unsupported"] as const;
export type Role = typeof roles[number];
export interface Segment { text: string; role?: Role | "gift" | "material" }
export interface Example {
  query: string; template: string;
  tokens: { text: string; normalized: string; start: number; end: number; label: string }[];
}

/** Label composed segments directly; never run the rules parser as a label oracle. */
export function annotate(segments: Segment[], template: string): Example {
  let query = "";
  const ranges = segments.map(segment => {
    if (query) query += " ";
    const start = query.length;
    query += segment.text;
    return { ...segment, start, end: query.length };
  });
  const started = new Set<number>();
  const tokens = tokenize(query).map(token => {
    const index = ranges.findIndex(range => token.start >= range.start && token.end <= range.end);
    if (index < 0) throw new Error("Token crosses annotation boundary");
    const role = ranges[index]!.role;
    const label = role ? `${started.has(index) ? "I" : "B"}-${role}` : "O";
    started.add(index);
    return { ...token, label };
  });
  return { query, template, tokens };
}

// Numbers share an ID; the decoder retains the original token for exact money/size values.
export function vocabularyKey(normalized: string): string {
  return /^\d+(?:,\d{3})*(?:\.\d+)?$/.test(normalized) ? "<number>" : normalized;
}

export const templateSplits = {
  train: ["compact", "show", "find", "want", "size-first", "price-first", "feature-first", "color-last"],
  validation: ["please", "gender-last"],
  test: ["would-like", "price-middle"],
} as const;
export type Split = keyof typeof templateSplits;
