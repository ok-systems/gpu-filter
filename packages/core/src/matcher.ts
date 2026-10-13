import { validateFilter } from "./schema.ts";
import type { CatalogProduct, CatalogVariant, EcommerceFilter, ProductMatch } from "./types.ts";

/** Normalize text for case-insensitive catalogue comparisons. */
const key = (s: string) => s.trim().toLowerCase();

/** Check stock, size, gift eligibility and price on one variant. */
function variantMatches(v: CatalogVariant, f: EcommerceFilter): boolean {
  if (f.gift && (!v.tags?.includes("gift") || v.currency !== "USD" || v.priceMinor >= 10000)) {
    return false;
  }
  if ((f.availableOnly ?? true) && !v.available) {
    return false;
  }
  if (f.sizes && (v.size === null || !f.sizes.some((s) => key(s) === key(v.size!)))) {
    return false;
  }
  if (!f.price) {
    return true;
  }
  if (v.currency !== f.price.currency) {
    return false;
  }
  const { min, max } = f.price;
  return (
    (!min || (min.inclusive ? v.priceMinor >= min.amountMinor : v.priceMinor > min.amountMinor)) &&
    (!max || (max.inclusive ? v.priceMinor <= max.amountMinor : v.priceMinor < max.amountMinor))
  );
}

/** Return matching colorways and variants with a representative item for display. */
export function matchCatalog(
  catalog: readonly CatalogProduct[],
  input: EcommerceFilter,
): ProductMatch[] {
  const f = validateFilter(input);
  const matches: ProductMatch[] = [];
  for (const product of catalog) {
    const colorways = product.colorways.flatMap((c) => {
      if (f.gift && !c.accessory) {
        return [];
      }
      if (f.materialsAny && !f.materialsAny.some((m) => c.materials?.includes(m))) {
        return [];
      }
      if (f.materials && !f.materials.every((m) => c.materials?.includes(m))) {
        return [];
      }
      if (f.categories && !f.categories.some((x) => c.categories.includes(x))) {
        return [];
      }
      if (f.genders && !f.genders.some((x) => c.genders.includes(x))) {
        return [];
      }
      if (f.features && !f.features.every((x) => c.features.includes(x))) {
        return [];
      }
      if (
        f.colors &&
        !f.colors.some((x) =>
          x.kind === "name"
            ? key(x.value) === key(c.color)
            : c.colorGroups.some((g) => key(g) === key(x.value)),
        )
      ) {
        return [];
      }
      const variants = c.variants.filter((v) => variantMatches(v, f));
      return variants.length ? [{ ...c, variants }] : [];
    });
    const first = colorways[0];
    const representative = first?.variants[0];
    if (!first || !representative) {
      continue;
    }
    const prices = new Map<string, { currency: string; minMinor: number; maxMinor: number }>();
    for (const c of colorways) {
      for (const v of c.variants) {
        const range = prices.get(v.currency);
        if (range) {
          range.minMinor = Math.min(range.minMinor, v.priceMinor);
          range.maxMinor = Math.max(range.maxMinor, v.priceMinor);
        } else {
          prices.set(v.currency, {
            currency: v.currency,
            minMinor: v.priceMinor,
            maxMinor: v.priceMinor,
          });
        }
      }
    }
    matches.push({
      id: product.id,
      name: product.name,
      brand: product.brand,
      colorways,
      display: {
        colorwayId: first.id,
        color: first.color,
        image: first.image,
        variant: representative,
      },
      prices: [...prices.values()],
    });
  }
  return matches;
}
