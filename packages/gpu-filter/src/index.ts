import { createRulesParser } from "../../parser-rules/src/index.ts";
import type { TokenRole } from "../../parser-rules/src/index.ts";
import type { EcommerceFilter } from "../../core/src/types.ts";

export type Backend = "auto" | "rules" | "cpu" | "webgpu";
export interface ParseOptions {
  backend?: Backend;
  currency?: "USD" | "EUR" | "GBP";
  namedColors?: readonly string[];
}
export interface Diagnostic {
  code: string;
  severity: "info" | "error";
  message: string;
  start?: number;
  end?: number;
}
export interface SourceSpan {
  start: number;
  end: number;
  text: string;
  role: TokenRole;
  field?: keyof EcommerceFilter;
}
export interface ModelInfo {
  id: string;
  version: string;
  parameters: number;
  downloadBytes: number;
}
export interface ParseOutput {
  status: "ok" | "needs-clarification" | "unavailable";
  filters: EcommerceFilter;
  diagnostics: Diagnostic[];
  spans: SourceSpan[];
  /** Actual backend, never the requested backend when it did not run. */
  backend: Exclude<Backend, "auto"> | null;
  requestedBackend: Backend;
  model: ModelInfo | null;
  timing: { parseMs: number };
}

const fields: Partial<Record<TokenRole, keyof EcommerceFilter>> = {
  category: "categories", gender: "genders", color: "colors", feature: "features", size: "sizes", price: "price", availability: "availableOnly",
};
const messages: Record<string, string> = {
  "unsupported-negation": "Negation is not supported yet.", "unsupported-or": "Choose one value instead of an OR expression.",
  "subjective-price": "Use an explicit price limit or range.", "unsupported-currency-conversion": "Currency conversion is not supported.",
  "ambiguous-size": "Specify a supported clothing size; numeric shoe sizing needs clarification.",
  "unknown-term": "This phrase is not in the supported vocabulary.", "invalid-price": "Use a valid price range with at most two decimal places and one currency.",
  "conflicting-filters": "Use one value per facet and a single price clause.",
};

/** Async public boundary shared by the demo and future learned runtimes. */
export async function parse(query: string, options: ParseOptions = {}): Promise<ParseOutput> {
  if (typeof query !== "string") throw new TypeError("query must be a string");
  const requestedBackend = options.backend ?? "auto";
  if (!["auto", "rules", "cpu", "webgpu"].includes(requestedBackend)) throw new TypeError("Unknown backend");
  const start = performance.now();
  if (requestedBackend === "cpu" || requestedBackend === "webgpu") {
    return { status: "unavailable", filters: {}, spans: [], backend: null, requestedBackend, model: null,
      diagnostics: [{ code: "backend-unavailable", severity: "error", message: `The ${requestedBackend} model runtime has not been implemented. No inference was performed.` }],
      timing: { parseMs: performance.now() - start } };
  }
  const analysis = createRulesParser({ defaultCurrency: options.currency ?? "USD", namedColors: options.namedColors }).analyze(query);
  const spans: SourceSpan[] = [];
  for (const t of analysis.tokens) {
    const previous = spans.at(-1);
    if (previous?.role === t.role && /^\s*$/.test(query.slice(previous.end, t.start))) {
      previous.end = t.end; previous.text = query.slice(previous.start, t.end);
    } else spans.push({ start: t.start, end: t.end, text: t.text, role: t.role, ...(fields[t.role] ? { field: fields[t.role] } : {}) });
  }
  const diagnostics: Diagnostic[] = analysis.issues.map((i, index) => ({ code: i.code, severity: "error",
    message: `${messages[i.code]}${i.phrase ? ` (${i.phrase})` : " Enter a query."}`, ...analysis.issueSpans[index] }));
  if (requestedBackend === "auto") diagnostics.unshift({ code: "rules-baseline", severity: "info",
    message: "Auto currently uses the rules baseline. No trained model or GPU inference is available yet." });
  return { status: analysis.issues.length ? "needs-clarification" : "ok", filters: analysis.filters, diagnostics, spans,
    backend: "rules", requestedBackend, model: null, timing: { parseMs: performance.now() - start } };
}

export type { EcommerceFilter } from "../../core/src/types.ts";
