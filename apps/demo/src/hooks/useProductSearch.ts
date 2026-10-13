import { useEffect, useState } from "react";
import { parse } from "gpu-filter";
import type { Backend, ParseOutput } from "gpu-filter";

import { matchCatalog } from "../../../../packages/core/src/matcher.ts";
import type { ProductMatch } from "../../../../packages/core/src/types.ts";
import type { Catalogue } from "./useCatalogue.ts";

const INITIAL_QUERY = "Please find grey pants over $50 but under $200, thanks.";
const ITEMS_PER_PAGE = 12;

interface SearchRequest {
  query: string;
  backend: Backend;
  delay: number;
}

interface SearchResult {
  request: SearchRequest;
  output: ParseOutput | null;
  matches: ProductMatch[];
  matchMs: number;
  error: string | null;
}

export function useProductSearch(catalogue: Catalogue | null) {

  const [request, setRequest] = useState<SearchRequest>({
    query: INITIAL_QUERY,
    backend: "webgpu",
    delay: 0,
  });

  const [result, setResult] = useState<SearchResult | null>(null);
  const [visible, setVisible] = useState(ITEMS_PER_PAGE);

  useEffect(() => {
    if (!catalogue) return;
    const { colors, products } = catalogue;

    // Inference cannot be aborted, but cleanup prevents an older request from
    // replacing the results of a newer query or backend selection.
    let cancelled = false;

    async function search() {
      try {
        // Its inference time!
        const output = await parse(request.query, {
          backend: request.backend,
          currency: "USD",
          namedColors: colors,
        });

        if (cancelled) return;

        const started = performance.now();
        const matches = output.status === "ok" ? matchCatalog(products, output.filters) : [];

        setResult({
          request,
          output,
          matches,
          matchMs: performance.now() - started,
          error: null,
        });
        setVisible(ITEMS_PER_PAGE);
      } catch (error) {
        if (!cancelled)
          setResult({
            request,
            output: null,
            matches: [],
            matchMs: 0,
            error: error instanceof Error ? error.message : "Search failed.",
          });
      }
    }
    const timer = setTimeout(() => void search(), request.delay);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [catalogue, request]);

  const busy = catalogue !== null && result?.request !== request;
  const output = result?.request === request ? result.output : null;

  return {
    query: request.query,
    backend: request.backend,
    busy,
    output,
    result,
    visible,
    setQuery: (query: string) => setRequest((current) => ({ ...current, query, delay: 250 })),
    selectExample: (query: string) => setRequest((current) => ({ ...current, query, delay: 0 })),
    setBackend: (backend: Backend) => setRequest((current) => ({ ...current, backend, delay: 0 })),
    submit: () => setRequest((current) => ({ ...current, delay: 0 })),
    showMore: () => setVisible((current) => current + 12),
  };
}
export type ProductSearch = ReturnType<typeof useProductSearch>;
