import { createHash } from "node:crypto";
import { annotate, roles, vocabularyKey, templateSplits } from "./dataset.ts";
import type { Segment, Example, Split } from "./dataset.ts";
import type {
  EcommerceFilter,
  Material,
  ColorFilter,
} from "../packages/core/src/types.ts";

import {
  categoryAliases,
  genderAliases,
  sizeAliases,
  colorGroupAliases,
  giftAliases,
  materialAliases,
  featureAliases,
} from "../packages/parser-rules/src/lexicon.ts";

import { mapCategories } from "../packages/catalog-vuori/src/adapter.ts";
import { decodePrice } from "../packages/parser-model/src/index.ts";
import { tokenize } from "../packages/tokenizer/src/index.ts";

export const catalogueLabels = [
  "O",
  ...[...roles, "gift", "material"].flatMap((role) => [
    `B-${role}`,
    `I-${role}`,
  ]),
];

export interface ProductRow {
  id: string;
  styleId: string;
  name: string;
  category: string;
  color: string;
  tags: string[];
  taxonomy?: { tier3?: string };
}

export interface GroundedExample extends Example {
  styleId: string;
  expected: EcommerceFilter;
  unsupported: boolean;
}

export function styleSplit(id: string): Split {
  const bucket = createHash("sha256").update(id).digest().readUInt32LE(0) % 10;
  return bucket < 8 ? "train" : bucket === 8 ? "validation" : "test";
}

export function generateCatalogueDataset(
  rows: ProductRow[],
  perTemplate = 1200,
  conversational = false,
  listMode = false,
): Record<Split, GroundedExample[]> {
  let state = 20261013;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const pick = <T>(a: readonly T[]) => a[Math.floor(random() * a.length)]!;
  const shuffle = <T>(values: readonly T[]) => {
    const a = [...values];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };
  const pools = {
    train: rows.filter((r) => styleSplit(r.styleId) === "train"),
    validation: rows.filter((r) => styleSplit(r.styleId) === "validation"),
    test: rows.filter((r) => styleSplit(r.styleId) === "test"),
  };
  const data: Record<Split, GroundedExample[]> = {
    train: [],
    validation: [],
    test: [],
  };

  const seen = new Set<string>();

  for (const split of Object.keys(data) as Split[])
    for (const template of templateSplits[split]) {
      const materialPools = new Map<string, ProductRow[]>();
      for (const row of pools[split])
        for (const tag of row.tags.filter((t) => t.startsWith("material:"))) {
          const entries = materialPools.get(tag) ?? [];
          entries.push(row);
          materialPools.set(tag, entries);
        }
      for (let count = 0, attempts = 0; count < perTemplate; attempts++) {
        if (attempts > perTemplate * 100)
          throw new Error("Not enough unique examples");
        const anchor =
          random() < 0.55 ? pick([...materialPools.keys()]) : undefined;
        const row = pick(anchor ? materialPools.get(anchor)! : pools[split]);
        if (!row) throw new Error("Empty style split");
        const f: EcommerceFilter = {};
        const parts: Record<string, Segment[]> = {};
        const set = (name: string, text: string, role: Segment["role"]) => {
          parts[name] = [{ text, role }];
        };
        const categories = mapCategories(row.name, "", row.category);
        if (row.taxonomy?.tier3 === "Tops") categories.push("top");
        if (categories.length && random() < 0.85) {
          const value =
            conversational && random() < 0.3
              ? pick(categoryAliases)[0]
              : pick(categories);
          set(
            "category",
            pick(categoryAliases.find(([c]) => c === value)![1]),
            "category",
          );
          f.categories = [value];
        }
        if (listMode && f.categories && random() < 0.7) {
          const count = 2 + Math.floor(random() * 5);
          const choices = [
            f.categories[0]!,
            ...shuffle(
              categoryAliases
                .map(([v]) => v)
                .filter((v) => v !== f.categories![0]),
            ).slice(0, count - 1),
          ];
          const comma = random() < 0.65;
          parts.category = choices.flatMap((value, i) => [
            ...(i
              ? [
                  {
                    text:
                      comma && i < choices.length - 1
                        ? ","
                        : comma && random() < 0.5
                          ? ", or"
                          : "or",
                  },
                ]
              : []),
            {
              text: pick(categoryAliases.find(([v]) => v === value)![1]),
              role: "category" as const,
            },
          ]);
          f.categories = choices;
        }
        if (random() < 0.5) {
          const [value, aliases] = pick(genderAliases);
          set("gender", pick(aliases), "gender");
          f.genders = [value];
        }
        if (random() < (conversational ? 0.8 : 0.4)) {
          const color =
            conversational && random() < 0.8
              ? pick(colorGroupAliases)
              : undefined;
          const text = color ? pick(color[1]) : row.color;
          const group = colorGroupAliases.find(([, aliases]) =>
            aliases.includes(text.toLowerCase()),
          );
          const value: ColorFilter = group
            ? { kind: "group", value: group[0] }
            : { kind: "name", value: text };
          set("color", text, "color");
          if (
            materialAliases.some(([, aliases]) =>
              aliases.includes(row.color.toLowerCase()),
            )
          )
            parts.color!.unshift({ text: "in" });
          f.colors = [value];
          if (conversational && random() < 0.5) {
            const other = pick(
              colorGroupAliases.filter(([v]) => v !== value.value),
            );
            parts.color!.push(
              { text: "or" },
              { text: pick(other[1]), role: "color" },
            );
            f.colors.push({ kind: "group", value: other[0] });
          }
        }
        if (listMode && random() < 0.85) {
          const choices = shuffle(colorGroupAliases).slice(
            0,
            2 + Math.floor(random() * 7),
          );
          const comma = random() < 0.65;
          parts.color = choices.flatMap(([value, aliases], i) => [
            ...(i
              ? [
                  {
                    text:
                      comma && i < choices.length - 1
                        ? ","
                        : comma && random() < 0.5
                          ? ", or"
                          : "or",
                  },
                ]
              : []),
            { text: pick(aliases), role: "color" as const },
          ]);
          f.colors = choices.map(([value]) => ({
            kind: "group" as const,
            value,
          }));
        }
        if (random() < 0.45) {
          const [value, aliases] = pick(sizeAliases);
          parts.size = [
            ...(random() < 0.7 ? [{ text: "size" }] : []),
            { text: pick(aliases), role: "size" },
          ];
          f.sizes = [value];
          if (random() < 0.12 && !f.categories?.includes("shoes")) {
            const value = pick(["28", "30", "32", "34"]);
            parts.size = [{ text: "size" }, { text: value, role: "size" }];
            f.sizes = [value];
          }
        }
        if (random() < 0.65) {
          const currency = pick(["$", "€", "£"]),
            amount = `${30 + Math.floor(random() * 200)}${random() < 0.2 ? ".50" : ""}`;
          const price =
            random() < 0.15
              ? `between ${currency}30 and ${currency}${amount}`
              : `${pick(["under", "below", "over", "above", "at least", "at most", "up to", "exactly"])} ${currency}${amount}`;
          set("price", price, "price");
          f.price = decodePrice(
            tokenize(price).map((t) => t.normalized),
            "USD",
          )!;
        }
        const evidenced = row.tags
          .filter((t) => t.startsWith("material:"))
          .map((t) => t.slice(9) as Material);
        if (evidenced.length && random() < 0.7) {
          const values = [
            anchor ? (anchor.slice(9) as Material) : pick(evidenced),
          ];
          if (evidenced.length > 1 && random() < 0.25) {
            const other = pick(evidenced.filter((m) => m !== values[0]));
            values.push(other);
          }
          parts.material = values.flatMap((m, i) => [
            ...(i ? [{ text: "and" }] : []),
            {
              text: pick(materialAliases.find(([v]) => v === m)![1]),
              role: "material" as const,
            },
          ]);
          f.materials = values;
          if (random() < 0.35)
            parts.material.unshift({
              text: pick(["made from", "made of", "with"]),
            });
        }
        if (listMode && random() < 0.7) {
          const choices = shuffle(materialAliases).slice(
            0,
            2 + Math.floor(random() * 5),
          );
          const any = random() < 0.7,
            comma = random() < 0.65;
          parts.material = choices.flatMap(([value, aliases], i) => [
            ...(i
              ? [
                  {
                    text:
                      comma && i < choices.length - 1
                        ? ","
                        : any
                          ? "or"
                          : "and",
                  },
                ]
              : []),
            { text: pick(aliases), role: "material" as const },
          ]);
          delete f.materials;
          if (any) f.materialsAny = choices.map(([value]) => value);
          else f.materials = choices.map(([value]) => value);
        }
        if (random() < 0.3) {
          set("gift", pick(giftAliases), "gift");
          f.gift = true;
        }
        if (random() < 0.2) {
          const [value, aliases] = pick(featureAliases);
          set("feature", pick(aliases), "feature");
          f.features = [value];
        }
        if (random() < 0.15) {
          const stock = pick([
            "in stock",
            "available",
            "include sold out too",
            "include sold-out",
          ]);
          set("stock", stock, "availability");
          f.availableOnly = stock.startsWith("include") ? false : true;
          if (stock.startsWith("include") && random() < 0.5)
            parts.stock = [
              { text: "sold-out", role: "availability" },
              { text: "too" },
            ];
        }
        if (!Object.keys(f).length) continue;
        const ordering: Record<string, string[]> = {
          compact: [
            "gift",
            "gender",
            "color",
            "material",
            "feature",
            "category",
            "size",
            "price",
            "stock",
          ],
          show: [
            "gender",
            "material",
            "category",
            "gift",
            "color",
            "price",
            "size",
            "stock",
          ],
          find: [
            "color",
            "gift",
            "category",
            "feature",
            "material",
            "size",
            "price",
            "gender",
            "stock",
          ],
          want: [
            "gift",
            "material",
            "category",
            "gender",
            "color",
            "size",
            "price",
            "feature",
            "stock",
          ],
          "size-first": [
            "size",
            "color",
            "material",
            "category",
            "gift",
            "gender",
            "price",
            "feature",
            "stock",
          ],
          "price-first": [
            "price",
            "gift",
            "gender",
            "category",
            "material",
            "size",
            "color",
            "feature",
            "stock",
          ],
          "feature-first": [
            "feature",
            "material",
            "gender",
            "gift",
            "color",
            "category",
            "price",
            "size",
            "stock",
          ],
          "color-last": [
            "gender",
            "category",
            "material",
            "size",
            "price",
            "gift",
            "color",
            "feature",
            "stock",
          ],
          please: [
            "gift",
            "category",
            "material",
            "gender",
            "size",
            "color",
            "price",
            "feature",
            "stock",
          ],
          "gender-last": [
            "material",
            "color",
            "category",
            "price",
            "gift",
            "size",
            "feature",
            "gender",
            "stock",
          ],
          "would-like": [
            "material",
            "gift",
            "category",
            "size",
            "color",
            "gender",
            "price",
            "feature",
            "stock",
          ],
          "price-middle": [
            "gender",
            "category",
            "price",
            "gift",
            "material",
            "color",
            "size",
            "feature",
            "stock",
          ],
        };
        let order = [...ordering[template]!];
        if (conversational && random() < 0.5)
          order = [
            "category",
            "color",
            "price",
            "material",
            "gift",
            "size",
            "gender",
            "feature",
            "stock",
          ];
        const segments: Segment[] = [];
        for (const name of order) {
          if (!parts[name]) continue;
          if (conversational && segments.length && random() < 0.65)
            segments.push({
              text: pick([
                "and",
                "that are",
                "which are",
                "thar are",
                "with",
                "in",
                "that is",
              ]),
            });
          if (conversational && name === "price" && random() < 0.3)
            segments.push({ text: "with a price" });
          segments.push(...parts[name]!);
        }
        if (conversational && random() < 0.5)
          segments.unshift({
            text: pick([
              "I'm looking for",
              "I am looking for",
              "could you show me",
              "can I get",
              "I need",
              "I'd like",
              "please find me",
              "do you have",
            ]),
          });
        if (random() < 0.4)
          segments.unshift({
            text: pick([
              "show me",
              "find",
              "i want",
              "please",
              "i would like",
              "hey can you find",
            ]),
          });
        if (random() < 0.15) segments.push({ text: "please" });
        const unsupported = random() < 0.15;
        if (unsupported)
          segments.push({
            text: pick([
              "cheap",
              "not red",
              "or shoes",
              "for hiking",
              "xyznew",
              "luxurious",
            ]),
            role: "unsupported",
          });
        if (random() < 0.15)
          for (const s of segments) s.text = s.text.toUpperCase();
        if (random() < 0.15)
          for (const s of segments) s.text = s.text.replaceAll("'", "’");
        const example = annotate(segments, template);
        const queryKey = example.tokens.map((t) => t.normalized).join(" ");
        if (seen.has(queryKey)) continue;
        seen.add(queryKey);
        data[split].push({
          ...example,
          styleId: row.styleId,
          expected: f,
          unsupported,
        });
        count++;
      }
    }
  return data;
}
export { vocabularyKey, templateSplits };
