import type { ParseRequest } from "./request.ts";
import type { BackendExecution } from "./backends.ts";
import type { ParseOutput } from "./types.ts";
import { createSourceSpans } from "./source-spans.ts";
import { formatDiagnostics } from "./diagnostics.ts";

/** Assemble the public response; stopped requests never claim a successful backend. */
export function formatOutput(request: ParseRequest, execution: BackendExecution, startedAt: number): ParseOutput {
  if (execution.status !== "completed") {
    return {
      status: execution.status,
      filters: {}, spans: [],
      backend: null, requestedBackend: request.requestedBackend, model: null,
      diagnostics: [execution.diagnostic],
      timing: { parseMs: performance.now() - startedAt },
    };
  }

  const { analysis } = execution;
  const spans = createSourceSpans(request.query, analysis);
  const diagnostics = formatDiagnostics(analysis, request.requestedBackend);
  return {
    status: analysis.issues.length ? "needs-clarification" : "ok",
    filters: analysis.filters,
    diagnostics,
    spans,
    backend: request.backend,
    requestedBackend: request.requestedBackend,
    model: execution.model,
    timing: { parseMs: performance.now() - startedAt, ...execution.timing },
  };
}
