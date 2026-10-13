import type { ParseOutput } from "gpu-filter";

function modelDetails(output: ParseOutput) {
  if (output.model) {
    const model = output.model;
    return `${model.id} v${model.version} · ${model.parameters.toLocaleString()} learned parameters · ${(model.downloadBytes / 1000).toFixed(1)} KB model assets. Runs locally on ${output.backend === "webgpu" ? "WebGPU" : "CPU"}.`;
  }
  return output.backend === "rules"
    ? "The deterministic rules baseline is selected. Choose WebGPU or CPU model to run the trained weights locally."
    : "No successful model inference was returned. Choose CPU or rules if WebGPU is unavailable.";
}

export function ParserInspector({ output }: { output: ParseOutput | null }) {
  return (
    <details className="inspector">
      <summary>
        See what the parser found{" "}
        <span id="actual-backend" className="backend-label">
          {output?.backend?.toUpperCase() ?? "NOT RUN"}
        </span>
      </summary>
      <p id="model-details" className="inspector-note">
        {output && modelDetails(output)}
      </p>
      <h3>Source tokens</h3>
      <div id="spans" className="spans">
        {output?.spans.map((span, index) => (
          <span
            key={index}
            className={`span-token role-${span.role}`}
            title={`${span.role}${span.field ? ` → ${span.field}` : ""} · [${span.start}, ${span.end})`}
          >
            {span.text}
            <small>{span.role}</small>
          </span>
        ))}
        {!output?.spans.length && (
          <p className="inspector-hint">No parsing was performed.</p>
        )}
      </div>
      <h3>Structured filters</h3>
      <pre id="filter-json" tabIndex={0}>
        {JSON.stringify(output?.filters ?? {}, null, 2)}
      </pre>
      <details>
        <summary>Full parse result</summary>
        <pre id="output-json" tabIndex={0}>
          {JSON.stringify(output ?? {}, null, 2)}
        </pre>
      </details>
    </details>
  );
}
