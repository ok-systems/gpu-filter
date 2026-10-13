import type { ParseOptions, ParseOutput } from "./types.ts";
import { validateRequest } from "./request.ts";
import { executeBackend } from "./backends.ts";
import { formatOutput } from "./output.ts";

/** Validate the request, execute its backend and format the public response. */
export async function parse(query: string, options: ParseOptions = {}): Promise<ParseOutput> {
  const request = validateRequest(query, options);
  const startedAt = performance.now();
  const execution = await executeBackend(request, startedAt);
  return formatOutput(request, execution, startedAt);
}
