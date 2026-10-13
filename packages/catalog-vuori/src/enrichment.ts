import { materials } from "../../core/src/types.ts";
import type { CatalogProduct, Material } from "../../core/src/types.ts";

/** Add validated material and gift tags to the matching colorways and variants. */
export function enrichVuoriCatalogue(catalog: CatalogProduct[], input: unknown): CatalogProduct[] {
  if (!Array.isArray(input)) {
    throw new TypeError("Expected tag families");
  }
  const annotations = new Map<string, { materials: Material[]; giftIds: Set<string> }>();
  const sources = new Map(catalog.flatMap((p) => p.colorways.map((c) => [c.id, c] as const)));
  for (const family of input) {
    if (!family || !Array.isArray(family.colorways)) {
      throw new TypeError("Invalid tag family");
    }
    for (const c of family.colorways) {
      const source = sources.get(c.id);
      if (
        !source ||
        annotations.has(c.id) ||
        !Array.isArray(c.tags) ||
        !Array.isArray(c.giftEligibleVariantIds) ||
        !Array.isArray(c.accessoryEvidence)
      ) {
        throw new TypeError("Invalid colorway annotation");
      }
      const values = c.tags
        .filter((tag: unknown) => typeof tag === "string" && tag.startsWith("material:"))
        .map((tag: string) => tag.slice(9));
      if (values.some((m: string) => !(materials as readonly string[]).includes(m))) {
        throw new TypeError("Unknown material tag");
      }
      const ids = new Set<string>(c.giftEligibleVariantIds);
      if (ids.size !== c.giftEligibleVariantIds.length) {
        throw new TypeError("Duplicate gift variant ID");
      }
      for (const id of ids) {
        const v = source.variants.find((v) => v.id === id);
        if (
          !v ||
          !source.accessory ||
          !c.accessoryEvidence.length ||
          v.currency !== "USD" ||
          v.priceMinor >= 10000
        ) {
          throw new TypeError("Invalid gift eligibility");
        }
      }
      annotations.set(c.id, { materials: [...new Set(values)] as Material[], giftIds: ids });
    }
  }
  if (annotations.size !== sources.size) {
    throw new TypeError("Incomplete catalogue annotations");
  }
  return catalog.map((p) => ({
    ...p,
    colorways: p.colorways.map((c) => {
      const a = annotations.get(c.id)!;
      return {
        ...c,
        materials: a.materials,
        variants: c.variants.map((v) => ({ ...v, tags: a.giftIds.has(v.id) ? ["gift"] : [] })),
      };
    }),
  }));
}
