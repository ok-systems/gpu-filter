export interface Token {
  text: string;
  normalized: string;

  /** UTF-16 offsets, matching JavaScript string.slice and browser selection APIs. */
  start: number;
  end: number;
}

/** Lowercase text and normalize apostrophes and dashes for matching. */
export function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[’‘]/g, "'").replace(/[‑–—]/g, "-");
}

/** Split a query into tokens while retaining its original text and offsets. */
export function tokenize(query: string): Token[] {
  const pattern =
    /(?:USD|EUR|GBP)(?=[\-‑–—]\d)|[$€£]|\d+(?:,\d{3})*(?:\.\d+)?|[\p{L}\p{N}]+(?:['’‘\-‑–—][\p{L}\p{N}]+)*|[^\s]/giu;
  return [...query.matchAll(pattern)].map((m) => ({
    text: m[0],
    normalized: normalizeText(m[0]),
    start: m.index,
    end: m.index + m[0].length,
  }));
}
