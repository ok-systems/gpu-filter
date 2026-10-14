import { createRulesParser } from "../../parser-rules/src/index.ts";
import type { QueryAnalysis } from "../../parser-rules/src/index.ts";
import { decodePredictions } from "../../parser-model/src/index.ts";
import { loadCpuModel, loadWebGpuModel } from "./model-loader.ts";
import type { LoadedModelRuntime } from "./model-loader.ts";
import type { Prediction } from "../../model-shared/src/index.ts";
import { validateModelInput } from "./request.ts";
import type { ParseRequest } from "./request.ts";
import { backendFailureDiagnostic } from "./diagnostics.ts";
import type { Diagnostic, ModelInfo, ParseOutput } from "./types.ts";

export interface CompletedExecution {
  status: "completed";
  analysis: QueryAnalysis;
  model: ModelInfo | null;
  timing: Omit<ParseOutput["timing"], "parseMs">;
}

export interface StoppedExecution {
  status: "needs-clarification" | "unavailable";
  diagnostic: Diagnostic;
}

export type BackendExecution = CompletedExecution | StoppedExecution;

export async function executeBackend(request: ParseRequest, startedAt: number): Promise<BackendExecution> {
  return (request.backend === "rules")
    ? runRulesBackend(request)
    : runModelBackend(request, startedAt);
}

function runRulesBackend(request: ParseRequest): CompletedExecution {
  const parser = createRulesParser({
    defaultCurrency: request.currency,
    namedColors: request.namedColors,
  });
  return { status: "completed", analysis: parser.analyze(request.query), model: null, timing: {} };
}

async function runModelBackend(request: ParseRequest, startedAt: number): Promise<BackendExecution> {

  const inputIssue = validateModelInput(request.query);
  if (inputIssue) return { status: "needs-clarification", diagnostic: inputIssue };

  let loaded: LoadedModelRuntime;

  try {
    loaded = request.backend === "cpu"
      ? await loadCpuModel()
      : await loadWebGpuModel();
  } catch (error) {
    return { status: "unavailable", diagnostic: backendFailureDiagnostic("initialization", error) };
  }

  // Preserve the API's existing timing boundary: preflight plus model loading.
  const modelLoadMs = performance.now() - startedAt;
  const inferenceStartedAt = performance.now();

  let predictions: Prediction[];

  try {
    predictions = await loaded.model.predict(request.query);
    // console.log('-- Predictions:', predictions);
  } catch (error) {
    return { status: "unavailable", diagnostic: backendFailureDiagnostic("inference", error) };
  }

  const inferenceMs = performance.now() - inferenceStartedAt;

  const analysis = decodePredictions(request.query, predictions, {
    defaultCurrency: request.currency,
    namedColors: request.namedColors,
  });

  const manifest = loaded.model.manifest;

  return {
    status: "completed",
    analysis,
    model: {
      id: manifest.id, version: manifest.version,
      parameters: manifest.parameters, downloadBytes: loaded.downloadBytes,
    },
    timing: { modelLoadMs, inferenceMs },
  };
}
