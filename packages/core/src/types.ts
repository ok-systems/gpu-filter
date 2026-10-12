/** Public contract shared by future rules, CPU, and GPU parsers. */
export const categories = [
  "jacket", "hoodie", "vest", "sweatshirt", "joggers", "pants", "shorts",
  "boardshorts", "leggings", "shirt", "t-shirt", "polo", "tank", "bra",
  "dress", "skirt", "shoes", "hat", "bag", "underwear", "accessory", "top",
] as const;
export type Category = (typeof categories)[number];
export const features = [
  "water-resistant", "waterproof", "moisture-wicking", "quick-drying",
  "anti-odor", "4-way-stretch", "2-way-stretch", "recycled-content",
] as const;
export type Feature = (typeof features)[number];
export type Gender = "mens" | "womens";
export type ColorFilter = { kind: "group" | "name"; value: string };
export type PriceBound = { amountMinor: number; inclusive: boolean };
export type PriceFilter = { currency: string; min?: PriceBound; max?: PriceBound };

/** Values within one facet are OR; different facets and features are AND. */
export interface EcommerceFilter {
  categories?: Category[];
  genders?: Gender[];
  colors?: ColorFilter[];
  sizes?: string[];
  features?: Feature[];
  price?: PriceFilter;
  /** Defaults to true. */
  availableOnly?: boolean;
}

/** Parsers must report unsupported/ambiguous phrases rather than invent filters. */
export interface QueryIssue {
  code: "unsupported-negation" | "unsupported-or" | "subjective-price" |
    "unsupported-currency-conversion" | "ambiguous-size" | "unknown-term" |
    "invalid-price" | "conflicting-filters" | "uncertain-model";
  phrase: string;
}
export interface ParseResult {
  filters: EcommerceFilter;
  issues: QueryIssue[];
}

export interface CatalogVariant {
  id: string;
  sku: string | null;
  size: string | null;
  currency: string;
  priceMinor: number;
  available: boolean;
  url: string;
}
export interface CatalogColorway {
  id: string;
  name: string;
  color: string;
  colorGroups: string[];
  categories: Category[];
  genders: Gender[];
  features: Feature[];
  image: { url: string; alt: string } | null;
  variants: CatalogVariant[];
}
export interface CatalogProduct {
  id: string;
  name: string;
  brand: string;
  colorways: CatalogColorway[];
}
export interface MatchingColorway extends Omit<CatalogColorway, "variants"> {
  variants: CatalogVariant[];
}
export interface ProductMatch {
  id: string;
  name: string;
  brand: string;
  colorways: MatchingColorway[];
  /** Representative variant/image from the first matching colorway. */
  display: {
    colorwayId: string;
    color: string;
    image: CatalogColorway["image"];
    variant: CatalogVariant;
  };
  /** Ranges cover matching variants only, grouped by currency. */
  prices: { currency: string; minMinor: number; maxMinor: number }[];
}
