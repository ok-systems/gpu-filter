import type { QueryAnalysis } from "../../parser-rules/src/index.ts";
import { WebGpuError } from "../../model-webgpu/src/index.ts";
import type { Backend, Diagnostic } from "./types.ts";

const issueMessages: Record<string, string> = {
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

/** Preserve parser issue wording and the corresponding original source offsets. */
export function formatDiagnostics(analysis: QueryAnalysis, requestedBackend: Backend): Diagnostic[] {
  const diagnostics: Diagnostic[] = analysis.issues.map((issue, issueIndex) => ({
    code: issue.code,
    severity: "error",
    message: `${issueMessages[issue.code]}${issue.phrase ? ` (${issue.phrase})` : " Enter a query."}`,
    ...analysis.issueSpans[issueIndex],
  }));
  if (requestedBackend === "auto") {
    diagnostics.unshift({
      code: "rules-baseline",
      severity: "info",
      message: "Auto currently uses the rules baseline. Select cpu or webgpu to run the trained model explicitly.",
    });
  }
  return diagnostics;
}

/** Initialization and inference fail differently; neither substitutes another backend. */
export function backendFailureDiagnostic(stage: "initialization" | "inference", error: unknown): Diagnostic {
  const message = error instanceof Error ? error.message : "unknown error";
  const fallbackCode = stage === "initialization" ? "model-load-failed" : "model-inference-failed";
  const explanation = stage === "initialization"
    ? "No query inference was performed."
    : "No result or fallback was returned.";
  return {
    code: error instanceof WebGpuError ? error.code : fallbackCode,
    severity: "error",
    message: `Model ${stage} failed: ${message}. ${explanation}`,
  };
}
