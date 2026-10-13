import { createRulesParser } from "../../parser-rules/src/index.ts";
import type { TokenRole } from "../../parser-rules/src/index.ts";
import type { QueryAnalysis } from "../../parser-rules/src/index.ts";
import type { EcommerceFilter } from "../../core/src/types.ts";
import { loadCpuModel, loadWebGpuModel } from "./model-loader.ts";
import { WebGpuError } from "../../model-webgpu/src/index.ts";
import { decodePredictions } from "../../parser-model/src/index.ts";
import { tokenize } from "../../tokenizer/src/index.ts";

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
  timing: { parseMs: number; modelLoadMs?: number; inferenceMs?: number };
}

const fields: Partial<Record<TokenRole, keyof EcommerceFilter>> = {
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

const messages: Record<string, string> = {
  "unsupported-negation": "Negation is not supported yet.",
  "unsupported-or":
    "Only lists within colors, categories or materials support OR; this expression needs grouping.",
  "subjective-price": "Use an explicit price limit or range.",
  "unsupported-currency-conversion": "Currency conversion is not supported.",
  "ambiguous-size": "Specify a supported clothing size; numeric shoe sizing needs clarification.",
  "unknown-term": "This phrase is not in the supported vocabulary.",
  "invalid-price": "Use a valid price range with at most two decimal places and one currency.",
  "conflicting-filters":
    "Use one coherent list per facet, avoid mixing AND/OR in a list, and use a single price clause.",
  "uncertain-model":
    "The model could not confidently recognize this phrase. Try a supported term or the rules backend.",
};

/** Parse a search query with the requested backend and report filters and diagnostics. */
export async function parse(query: string, options: ParseOptions = {}): Promise<ParseOutput> {
  if (typeof query !== "string") {
    throw new TypeError("query must be a string");
  }

  const requestedBackend = options.backend ?? "auto";

  if (!["auto", "rules", "cpu", "webgpu"].includes(requestedBackend)) {
    throw new TypeError("Unknown backend");
  }

  if (options.currency && !["USD", "EUR", "GBP"].includes(options.currency)) {
    throw new TypeError("Unsupported default currency");
  }

  const start = performance.now();
  let analysis: QueryAnalysis;
  let model: ModelInfo | null = null;
  const timing: ParseOutput["timing"] = { parseMs: 0 };

  if (requestedBackend === "cpu" || requestedBackend === "webgpu") {
    const length = query.length <= 8192 ? tokenize(query).length : 129;
    if (!length) {
      return {
        status: "needs-clarification",
        filters: {},
        spans: [],
        backend: null,
        requestedBackend,
        model: null,
        diagnostics: [
          {
            code: "unknown-term",
            severity: "error",
            message: "Enter a query; no inference was performed.",
            start: 0,
            end: query.length,
          },
        ],
        timing: { parseMs: performance.now() - start },
      };
    }

    if (query.length > 8192 || length > 128) {
      return {
        status: "needs-clarification",
        filters: {},
        spans: [],
        backend: null,
        requestedBackend,
        model: null,
        diagnostics: [
          {
            code: "query-too-long",
            severity: "error",
            message:
              "The model supports at most 128 tokens and 8,192 UTF-16 code units. Shorten the query; no inference was performed.",
          },
        ],
        timing: { parseMs: performance.now() - start },
      };
    }

    let loaded:
      Awaited<ReturnType<typeof loadCpuModel>> | Awaited<ReturnType<typeof loadWebGpuModel>>;

    try {
      loaded = requestedBackend === "cpu" ? await loadCpuModel() : await loadWebGpuModel();
    } catch (error) {
      return {
        status: "unavailable",
        filters: {},
        spans: [],
        backend: null,
        requestedBackend,
        model: null,
        diagnostics: [
          {
            code: error instanceof WebGpuError ? error.code : "model-load-failed",
            severity: "error",
            message: `Model initialization failed: ${error instanceof Error ? error.message : "unknown error"}. No query inference was performed.`,
          },
        ],
        timing: { parseMs: performance.now() - start },
      };
    }
    timing.modelLoadMs = performance.now() - start;
    const inferenceStart = performance.now();

    let predictions;
    try {
      predictions = await loaded.model.predict(query);
    } catch (error) {
      return {
        status: "unavailable",
        filters: {},
        spans: [],
        backend: null,
        requestedBackend,
        model: null,
        diagnostics: [
          {
            code: error instanceof WebGpuError ? error.code : "model-inference-failed",
            severity: "error",
            message: `Model inference failed: ${error instanceof Error ? error.message : "unknown error"}. No result or fallback was returned.`,
          },
        ],
        timing: { parseMs: performance.now() - start },
      };
    }
    timing.inferenceMs = performance.now() - inferenceStart;
    analysis = decodePredictions(query, predictions, {
      defaultCurrency: options.currency ?? "USD",
      namedColors: options.namedColors,
    });
    const m = loaded.model.manifest;
    model = {
      id: m.id,
      version: m.version,
      parameters: m.parameters,
      downloadBytes: loaded.downloadBytes,
    };
  } else {
    analysis = createRulesParser({
      defaultCurrency: options.currency ?? "USD",
      namedColors: options.namedColors,
    }).analyze(query);
  }

  const spans: SourceSpan[] = [];
  for (const t of analysis.tokens) {
    const field =
      t.role === "material" && analysis.filters.materialsAny ? "materialsAny" : fields[t.role];
    const previous = spans.at(-1);
    if (previous?.role === t.role && /^\s*$/.test(query.slice(previous.end, t.start))) {
      previous.end = t.end;
      previous.text = query.slice(previous.start, t.end);
    } else {
      spans.push({
        start: t.start,
        end: t.end,
        text: t.text,
        role: t.role,
        ...(field ? { field } : {}),
      });
    }
  }

  const diagnostics: Diagnostic[] = analysis.issues.map((i, index) => ({
    code: i.code,
    severity: "error",
    message: `${messages[i.code]}${i.phrase ? ` (${i.phrase})` : " Enter a query."}`,
    ...analysis.issueSpans[index],
  }));

  if (requestedBackend === "auto") {
    diagnostics.unshift({
      code: "rules-baseline",
      severity: "info",
      message:
        "Auto currently uses the rules baseline. Select cpu or webgpu to run the trained model explicitly.",
    });
  }

  timing.parseMs = performance.now() - start;

  return {
    status: analysis.issues.length ? "needs-clarification" : "ok",
    filters: analysis.filters,
    diagnostics,
    spans,
    backend:
      requestedBackend === "cpu" || requestedBackend === "webgpu" ? requestedBackend : "rules",
    requestedBackend,
    model,
    timing,
  };
}

export type { EcommerceFilter } from "../../core/src/types.ts";
