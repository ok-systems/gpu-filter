import { tokenize } from "../../tokenizer/src/index.ts";
import type { Backend, ParseOptions, Diagnostic } from "./types.ts";

export interface ParseRequest {
  query: string;
  requestedBackend: Backend;
  backend: Exclude<Backend, "auto">;
  currency: NonNullable<ParseOptions["currency"]>;
  namedColors?: readonly string[];
}

/** Check caller arguments, then make defaults and the actual backend explicit. */
export function validateRequest(query: string, options: ParseOptions): ParseRequest {
  if (typeof query !== "string") throw new TypeError("query must be a string");

  const requestedBackend = options.backend ?? "auto";
  if (!["auto", "rules", "cpu", "webgpu"].includes(requestedBackend)) {
    throw new TypeError("Unknown backend");
  }

  if (options.currency && !["USD", "EUR", "GBP"].includes(options.currency)) {
    throw new TypeError("Unsupported default currency");
  }

  return {
    query,
    requestedBackend,
    backend: requestedBackend === "auto" ? "rules" : requestedBackend,
    currency: options.currency ?? "USD",
    namedColors: options.namedColors,
  };
}

/** Reject unsupported model inputs before downloading assets or starting inference. */
export function validateModelInput(query: string): Diagnostic | null {
  // Avoid tokenizing excessively large input just to reject it.
  if (query.length > 8192) return queryTooLongDiagnostic();
  const tokenCount = tokenize(query).length;
  if (tokenCount === 0) {
    return {
      code: "unknown-term", severity: "error",
      message: "Enter a query; no inference was performed.",
      start: 0, end: query.length,
    };
  }
  if (tokenCount > 128) return queryTooLongDiagnostic();
  return null;
}

function queryTooLongDiagnostic(): Diagnostic {
  return {
    code: "query-too-long", severity: "error",
    message: "The model supports at most 128 tokens and 8,192 UTF-16 code units. Shorten the query; no inference was performed.",
  };
}
