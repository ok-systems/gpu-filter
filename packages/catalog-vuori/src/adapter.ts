import type { CatalogProduct, Category, Feature, Gender } from "../../core/src/types.ts";

/** Require an object before reading source product fields. */
function record(v: unknown, path: string): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) {
    throw new TypeError(`${path}: expected object`);
  }
  return v as Record<string, unknown>;
}

/** Require a string for a source field. */
function string(v: unknown, path: string): string {
  if (typeof v !== "string" || !v.trim()) {
    throw new TypeError(`${path}: expected nonempty string`);
  }
  return v;
}

/** Require an array for a source field. */
function array(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) {
    throw new TypeError(`${path}: expected array`);
  }
  return v;
}

/** Validate each string in a source array. */
function strings(v: unknown, path: string): string[] {
  return array(v, path).map((x) => string(x, path));
}

const categoryRules: [Category, RegExp][] = [
  ["jacket", /\b(?:jacket|shell|parka|trench)\b/i],
  ["hoodie", /\bhoodie\b/i],
  ["vest", /\bvest\b/i],
  ["sweatshirt", /\b(?:sweatshirt|pullover|fleece|crew|half zip)\b/i],
  ["joggers", /\bjoggers?\b/i],
  ["pants", /\b(?:pants?|trousers?|chinos?)\b/i],
  ["shorts", /\bshorts?\b(?! sleeve)/i],
  ["boardshorts", /\bboardshorts?\b/i],
  ["leggings", /\bleggings?\b/i],
  ["shirt", /\b(?:shirt|button down)\b/i],
  ["t-shirt", /\b(?:tee|t-shirt)\b/i],
  ["polo", /\bpolo\b/i],
  ["tank", /\btank\b/i],
  ["bra", /\bbra\b/i],
  ["dress", /\bdress\b/i],
  ["skirt", /\bskirt\b/i],
  ["shoes", /\b(?:shoes?|sneakers?)\b/i],
  ["hat", /\b(?:hat|headwear|cap)\b/i],
  ["bag", /\b(?:bags?|hip pack|day tripper)\b/i],
  ["underwear", /\b(?:boxer|briefs?|underwear)\b/i],
];
const sourceCategoryFallback: Record<string, Category[]> = {
  Accessories: ["accessory"],
  Bags: ["bag"],
  Boardshorts: ["boardshorts"],
  "Boxers & Briefs": ["underwear"],
  Bra: ["bra"],
  "Button Down": ["shirt"],
  Headwear: ["hat"],
  "Jackets & Hoodies": ["jacket"],
  Joggers: ["joggers"],
  "Jumpsuits & Dresses": ["dress"],
  Leggings: ["leggings"],
  Pants: ["pants"],
  Shoes: ["shoes"],
  Shorts: ["shorts"],
  Skirts: ["skirt"],
  Tanks: ["tank"],
};

/** Map product names and source categories to supported filter categories. */
export function mapCategories(name: string, subtitle: string, sourceType: string): Category[] {
  const found = categoryRules
    .filter(([, pattern]) => pattern.test(`${name} ${subtitle}`))
    .map(([category]) => category);
  if (/\bsocks?\b/i.test(name)) {
    found.push("socks");
  }
  // Fleece jacket/hoodie titles do not make these ordinary sweatshirts.
  const specific =
    found.includes("jacket") || found.includes("hoodie") || found.includes("vest")
      ? found.filter((c) => c !== "sweatshirt")
      : found;
  const scoped = specific.filter(
    (c) =>
      !(c === "pants" && (specific.includes("shorts") || specific.includes("boardshorts"))) &&
      !(c === "sweatshirt" && specific.includes("socks")),
  );
  return scoped.length ? [...new Set(scoped)] : (sourceCategoryFallback[sourceType] ?? []);
}

const featureMap: Record<string, Feature> = {
  waterresistant: "water-resistant",
  waterproof: "waterproof",
  moisturewicking: "moisture-wicking",
  quickdrying: "quick-drying",
  antiodor: "anti-odor",
  "4waystretch": "4-way-stretch",
  "2waystretch": "2-way-stretch",
  recycled: "recycled-content",
  recycledcontent: "recycled-content",
  madewithrecycledcontent: "recycled-content",
};

/** Map explicit source feature names to supported filter features. */
export function mapFeatures(source: string[]): Feature[] {
  return [
    ...new Set(
      source.flatMap((s) => {
        const f = featureMap[s.toLowerCase().replace(/[\s-]/g, "")];
        return f ? [f] : [];
      }),
    ),
  ];
}

/** Convert captured Vuori products into the shared catalogue format. */
export function adaptVuoriCatalogue(input: unknown): CatalogProduct[] {
  return array(input, "catalogue").map((item, index) => {
    const p = record(item, `product[${index}]`);
    return {
      id: string(p.id, "product.id"),
      name: string(p.name, "product.name"),
      brand: string(p.brand, "product.brand"),
      colorways: array(p.colorways, "product.colorways").map((item) => {
        const c = record(item, "colorway");
        const id = string(c.id, "colorway.id");
        const name = string(c.name, "colorway.name");
        if (typeof c.category !== "string") {
          throw new TypeError("colorway.category: expected string");
        }
        const genders = strings(c.gender, "colorway.gender");
        if (genders.some((g) => g !== "mens" && g !== "womens")) {
          throw new TypeError("Unknown Vuori gender");
        }
        const imageSource = array(c.images, "colorway.images")[0];
        const image = imageSource ? record(imageSource, "image") : null;
        const categories = mapCategories(
          name,
          typeof c.subtitle === "string" ? c.subtitle : "",
          c.category || (typeof p.category === "string" ? p.category : ""),
        );
        const taxonomy = record(c.taxonomy, "colorway.taxonomy");
        if (taxonomy.tier3 === "Tops") {
          categories.push("top");
        }
        return {
          accessory:
            taxonomy.tier1 === "Accessories" ||
            taxonomy.tier3 === "Accessories" ||
            ["Accessories", "Bags", "Headwear", "Shoes"].includes(c.category),
          id,
          name,
          color: string(c.color, "colorway.color"),
          colorGroups: strings(c.colorGroups, "colorway.colorGroups"),
          categories,
          genders: genders as Gender[],
          features: mapFeatures(strings(c.features, "colorway.features")),
          image: image
            ? {
                url: string(image.src, "image.src"),
                alt: typeof image.alt === "string" ? image.alt : name,
              }
            : null,
          variants: array(c.variants, "colorway.variants").map((item) => {
            const v = record(item, "variant");
            if (v.productId !== id) {
              throw new TypeError("Variant belongs to another colorway");
            }
            if (typeof v.available !== "boolean") {
              throw new TypeError("Variant availability must be boolean");
            }
            if (!Number.isSafeInteger(v.priceMinor) || (v.priceMinor as number) < 0) {
              throw new TypeError("Invalid variant price");
            }
            const currency = string(v.currency, "variant.currency");
            if (!/^[A-Z]{3}$/.test(currency)) {
              throw new TypeError("Invalid variant currency");
            }
            return {
              id: string(v.id, "variant.id"),
              sku: v.sku === null ? null : string(v.sku, "variant.sku"),
              size: v.size === null ? null : string(v.size, "variant.size"),
              currency,
              priceMinor: v.priceMinor as number,
              available: v.available,
              url: string(v.url, "variant.url"),
            };
          }),
        };
      }),
    };
  });
}
