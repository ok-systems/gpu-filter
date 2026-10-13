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
  timing: { parseMs: number; modelLoadMs?: number; inferenceMs?: number };
}

