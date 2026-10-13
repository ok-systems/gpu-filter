import { useEffect, useState } from "react";
import type { CatalogProduct } from "../../../../packages/core/src/types.ts";

export interface Catalogue {
  products: CatalogProduct[];
  colors: string[];
  stats: string;
}

export function useCatalogue() {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("./catalogue.json", {
          signal: controller.signal,
        });
        if (!response.ok)
          throw new Error(`Catalog request failed (${response.status})`);
        const products: CatalogProduct[] = await response.json();
        const colorways = products.flatMap((product) => product.colorways);
        if (controller.signal.aborted) return;
        setCatalogue({
          products,
          colors: [...new Set(colorways.map((colorway) => colorway.color))],
          stats: `${products.length} styles / ${colorways.length} colorways / ${colorways.flatMap((colorway) => colorway.variants).length.toLocaleString()} variants`,
        });
      } catch (error) {
        if (!controller.signal.aborted)
          setError(
            error instanceof Error ? error.message : "Please reload the page.",
          );
      }
    }
    void load();
    return () => controller.abort();
  }, []);

  return { catalogue, error };
}
