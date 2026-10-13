import { matchCatalog } from "../../core/src/matcher.ts";
import type { CatalogProduct, ParseResult, ProductMatch } from "../../core/src/types.ts";

export interface QueryParser {
  /** Parse a query into shared filters and issues. */
  parse(query: string): ParseResult | Promise<ParseResult>;
}
export type SearchResult = ParseResult &
  ({ status: "matched"; results: ProductMatch[] } | { status: "needs-clarification"; results: [] });

/** Parse a query and match products only when it needs no clarification. */
export async function searchQuery(
  query: string,
  catalog: readonly CatalogProduct[],
  parser: QueryParser,
): Promise<SearchResult> {
  const parsed = await parser.parse(query);
  if (parsed.issues.length) {
    return { ...parsed, status: "needs-clarification", results: [] };
  }
  return { ...parsed, status: "matched", results: matchCatalog(catalog, parsed.filters) };
}
