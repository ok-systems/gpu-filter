/** Boolean scope over already identified facet spans; never identifies a facet. */
export interface FacetSpan {
  start: number;
  end: number;
  role: string;
}
export interface FacetList {
  spans: FacetSpan[];
  mode: "any" | "all";
  mixed: boolean;
  connectors: number[];
}

/** Group adjacent facet spans and determine their alternative or required semantics. */
export function facetLists(words: readonly string[], spans: readonly FacetSpan[]): FacetList[] {
  const result: FacetList[] = [];
  for (let i = 0; i < spans.length;) {
    const first = spans[i]!;
    if (!["color", "category", "material"].includes(first.role)) {
      i++;
      continue;
    }
    const group = [first],
      connectors: number[] = [];
    let hasOr = false,
      hasAnd = false,
      end = i + 1;
    while (end < spans.length) {
      const previous = group.at(-1)!,
        next = spans[end]!;
      const gap = words.slice(previous.end, next.start).join(" ");
      if (next.role !== first.role || ![",", "or", ", or", "and", ", and"].includes(gap)) {
        break;
      }
      hasOr ||= gap.includes("or");
      hasAnd ||= gap.includes("and");
      for (let t = previous.end; t < next.start; t++) {
        connectors.push(t);
      }
      group.push(next);
      end++;
    }
    // Shopping color/category lists are alternatives even when phrased with AND.
    // Materials retain compositional ALL/ANY semantics; mixed material logic needs grouping.
    if (group.length > 1) {
      result.push({
        spans: group,
        mode: first.role === "material" && hasAnd && !hasOr ? "all" : "any",
        mixed: first.role === "material" && hasOr && hasAnd,
        connectors,
      });
    }
    i = end;
  }
  return result;
}
