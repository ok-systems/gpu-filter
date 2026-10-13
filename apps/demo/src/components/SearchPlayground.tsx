import { useLayoutEffect, useRef } from "react";
import type { Backend } from "gpu-filter";
import type { ProductSearch } from "../hooks/useProductSearch.ts";
import { backendLabel, filterLabels, searchTiming } from "../format.ts";
import { HighlightedQuery } from "./HighlightedQuery.tsx";
import { ParserInspector } from "./ParserInspector.tsx";

const legend = [
  ["category", "Product"],
  ["color", "Color"],
  ["price", "Price"],
  ["feature", "Material & feature"],
  ["size", "Size & audience"],
];

export function SearchPlayground({
  search,
  ready,
}: {
  search: ProductSearch;
  ready: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const highlight = useRef<HTMLDivElement>(null);
  const syncScroll = () => {
    if (highlight.current && input.current)
      highlight.current.scrollLeft = input.current.scrollLeft;
  };
  useLayoutEffect(syncScroll, [search.query, search.output]);
  const timing = search.busy
    ? "Updating…"
    : search.output
      ? searchTiming(search.output, search.result!.matchMs)
      : "";

  return (
    <section className="playground narrow" aria-label="Search playground">
      <form
        id="search-form"
        className="query-box"
        onSubmit={(event) => {
          event.preventDefault();
          search.submit();
        }}
      >
        <div className="input-row">
          <div className="query-editor">
            <div
              ref={highlight}
              id="query-highlight"
              className="query-highlight"
              aria-hidden="true"
            >
              <HighlightedQuery
                query={search.query}
                spans={search.output?.spans}
              />
            </div>
            <input
              ref={input}
              id="query"
              name="query"
              aria-label="What are you looking for?"
              type="text"
              value={search.query}
              autoComplete="off"
              spellCheck={false}
              maxLength={500}
              disabled={!ready}
              onChange={(event) => search.setQuery(event.target.value)}
              onScroll={syncScroll}
              onKeyUp={syncScroll}
              onClick={syncScroll}
            />
          </div>
          <button
            id="search-button"
            type="submit"
            aria-label="Search products"
            disabled={!ready || search.busy}
          >
            <span aria-hidden="true">↵</span>
          </button>
        </div>
      </form>
      <div className="query-controls">
        <label className="backend-control" htmlFor="backend">
          <span id="stage-label">
            {backendLabel(
              search.output?.backend ??
                search.result?.output?.backend ??
                null,
            )}
          </span>
          <select
            id="backend"
            aria-label="Inference backend"
            value={search.backend}
            onChange={(event) =>
              search.setBackend(event.target.value as Backend)
            }
          >
            <option value="webgpu">WebGPU</option>
            <option value="cpu">CPU</option>
            <option value="rules">Rules</option>
            <option value="auto">Auto (rules)</option>
          </select>
        </label>
      </div>
      <div className="query-output">
        <div
          id="filter-chips"
          className="filter-chips"
          aria-label="Extracted filters"
        >
          {search.output &&
            filterLabels(search.output.filters).map(({ field, label }) => (
              <span key={field} className="filter-chip" title={field}>
                {label}
              </span>
            ))}
        </div>
        <section
          id="diagnostics"
          className="diagnostics"
          aria-live="polite"
          hidden={!search.output?.diagnostics.length}
        >
          {search.output?.diagnostics.map((diagnostic, index) => (
            <p key={index} className={`diagnostic-${diagnostic.severity}`}>
              {diagnostic.message}
            </p>
          ))}
        </section>
        <div className="query-meta">
          <span>Processed on your device</span>
          <span id="timing" className="timing">
            {timing}
          </span>
        </div>
      </div>
      <ul className="token-legend" aria-label="Token highlight colors">
        {legend.map(([role, label]) => (
          <li key={role}>
            <i className={`role-${role}`} />
            {label}
          </li>
        ))}
      </ul>
      <ParserInspector output={search.output} />
    </section>
  );
}
