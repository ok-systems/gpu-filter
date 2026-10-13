import { useState } from "react";
import type { ParseOutput } from "gpu-filter";

function codeParts(query: string, output: ParseOutput) {
  return [
    { text: "import ", style: "keyword" },
    { text: "{ parse } " },
    { text: "from ", style: "keyword" },
    { text: '"gpu-filter"', style: "string" },
    { text: ";\n\n" },
    { text: "const ", style: "keyword" },
    { text: "result = " },
    { text: "await ", style: "keyword" },
    { text: "parse(\n  " },
    { text: JSON.stringify(query), style: "string" },
    { text: ",\n  { backend: " },
    { text: JSON.stringify(output.requestedBackend), style: "string" },
    { text: ", currency: " },
    { text: '"USD"', style: "string" },
    { text: " },\n);\n\n" },
    { text: "// The filters extracted from your phrase\n", style: "comment" },
    { text: "result.filters; " },
    { text: `// ${JSON.stringify(output.filters)}\n`, style: "comment" },
    { text: "result.spans;   " },
    { text: "// Tokens with their source positions\n", style: "comment" },
    { text: "result.diagnostics;" },
  ];
}

export function CodeExample({
  query,
  output,
}: {
  query: string;
  output: ParseOutput | null;
}) {
  const parts = output ? codeParts(query, output) : [];
  const code = parts.map((part) => part.text).join("");
  const [copyState, setCopyState] = useState<{
    code: string;
    message: string;
  } | null>(null);
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState({ code, message: "Copied!" });
    } catch {
      setCopyState({ code, message: "Select code to copy" });
    }
  }
  return (
    <section className="code-section narrow" aria-labelledby="use-title">
      <h2 id="use-title">Avalialbe as a React Hook</h2>
      <p className="section-copy">
        Pass a phrase and choose a backend. Get structured filters,
        <br className="desktop-break" /> source spans, and diagnostics back.
      </p>
      <div className="code-block">
        <div className="code-caption">
          JavaScript{" "}
          <button
            id="copy-code"
            type="button"
            disabled={!output}
            onClick={() => void copyCode()}
          >
            {copyState?.code === code ? copyState.message : "Copy code"}
          </button>
        </div>
        <pre className="api-code" tabIndex={0}>
          {parts.map((part, index) => (
            <span
              key={index}
              className={part.style ? `code-${part.style}` : undefined}
            >
              {part.text}
            </span>
          ))}
        </pre>
      </div>
    </section>
  );
}
