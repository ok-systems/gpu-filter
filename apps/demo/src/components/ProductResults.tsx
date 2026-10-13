import { useState } from "react";
import type { ProductMatch } from "../../../../packages/core/src/types.ts";
import type { ProductSearch } from "../hooks/useProductSearch.ts";
import { money, safeUrl } from "../format.ts";

function ProductCard({ match }: { match: ProductMatch }) {
  const { variant, image, color } = match.display;
  const imageUrl = image && safeUrl(image.url);
  const [failedImage, setFailedImage] = useState<string | null>(null);
  const selected = match.colorways.find(
    (colorway) => colorway.id === match.display.colorwayId,
  );
  const sizes = [
    ...new Set(
      selected?.variants.map((variant) => variant.size).filter(Boolean),
    ),
  ];
  return (
    <article className="product-card">
      <a
        className="product-image"
        href={safeUrl(variant.url) ?? "#"}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`View ${match.name} in ${color} on Vuori`}
      >
        {imageUrl && failedImage !== imageUrl ? (
          <img
            src={imageUrl}
            alt={`${match.name} in ${color}`}
            loading="lazy"
            decoding="async"
            onError={() => setFailedImage(imageUrl)}
          />
        ) : (
          <span className="image-fallback">Image unavailable</span>
        )}
      </a>
      <div className="product-detail">
        <div className="product-title">
          <h3>{match.name}</h3>
          <span className="product-price">
            {money(variant.priceMinor, variant.currency)}
          </span>
        </div>
        <p className="product-color">{color}</p>
        <p className="product-sizes">
          {variant.available ? "Available" : "Sold out"} · {sizes.join(" / ")}
        </p>
        {match.colorways.length > 1 && (
          <p className="other-colors">
            + {match.colorways.length - 1} other matching options
          </p>
        )}
      </div>
    </article>
  );
}

export function ProductResults({
  search,
  stats,
  catalogueError,
}: {
  search: ProductSearch;
  stats?: string;
  catalogueError: string | null;
}) {
  const result = search.result;
  const matches = result?.matches ?? [];
  let title = "Preparing your search";
  let emptyMessage: string | null = null;
  if (catalogueError) {
    title = "Catalog could not load";
    emptyMessage = catalogueError;
  } else if (result?.error) {
    title = "Search failed";
    emptyMessage = result.error;
  } else if (result?.output) {
    switch (result.output.status) {
      case "unavailable":
        title = "Model runtime unavailable";
        emptyMessage = "Choose CPU model or rules to continue.";
        break;
      case "needs-clarification":
        title = "Let's clarify that query";
        emptyMessage =
          "Adjust the query or choose the rules baseline to continue.";
        break;
      case "ok":
        title = `${matches.length} matching styles`;
        if (!matches.length)
          emptyMessage =
            "No variants match all these filters. Try another size, color, or price limit.";
    }
  }
  return (
    <section className="products-section" aria-labelledby="result-title">
      <div className="result-heading">
        <h2 id="result-title">{title}</h2>
        <p id="catalog-stats" className="catalog-stats">
          {stats ?? "Loading the catalog snapshot…"}
        </p>
      </div>
      <div
        id="results"
        className="product-grid"
        aria-live="polite"
        aria-busy={!catalogueError && (!result || search.busy)}
      >
        {matches.slice(0, search.visible).map((match) => (
          <ProductCard key={match.id} match={match} />
        ))}
        {emptyMessage && <div className="empty-state">{emptyMessage}</div>}
      </div>
      {search.visible < matches.length && (
        <button
          id="load-more"
          className="load-more"
          type="button"
          disabled={search.busy}
          onClick={search.showMore}
        >
          Show more matches ({Math.min(12, matches.length - search.visible)})
        </button>
      )}
      <p className="snapshot-note">
        Vuori catalog snapshot · 13 October 2026 · Prices in USD.
        <br />
        Stock and prices may have changed. Product images load from Vuori’s CDN.
      </p>
    </section>
  );
}
