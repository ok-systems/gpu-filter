import { readFile } from "node:fs/promises";
import { adaptVuoriCatalogue } from "../../packages/catalog-vuori/src/index.ts";
import type { ProductMatch } from "../../packages/core/src/types.ts";

export async function loadCatalogue() {
  const source = JSON.parse(await readFile(new URL("../../data/vuori-catalogue/products.json", import.meta.url), "utf8"));
  return adaptVuoriCatalogue(source);
}

export function summarizeMatches(matches: ProductMatch[]) {
  return matches.map(m => ({
    id: m.id, name: m.name, color: m.display.color, priceMinor: m.display.variant.priceMinor,
    currency: m.display.variant.currency, size: m.display.variant.size,
    url: m.display.variant.url, image: m.display.image,
    matchingColorways: m.colorways.length, matchingVariants: m.colorways.reduce((n, c) => n + c.variants.length, 0),
  }));
}
