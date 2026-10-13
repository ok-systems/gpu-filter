import { categories, features, materials } from "./types.ts";
import type { EcommerceFilter } from "./types.ts";

/** Report an invalid filter without silently changing its fields. */
function fail(message: string): never {
  throw new TypeError(`Invalid filter: ${message}`);
}

/** Require an object containing only the allowed fields. */
function object(value: unknown, keys: string[], path: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(`${path} must be an object`);
  }
  const result = value as Record<string, unknown>;
  for (const key of Object.keys(result)) {
    if (!keys.includes(key)) {
      fail(`${path}.${key} is unknown`);
    }
  }
  return result;
}

/** Require a nonempty list of supported string values. */
function list(value: unknown, path: string, allowed?: readonly string[]): void {
  if (!Array.isArray(value) || !value.length) {
    fail(`${path} must be a nonempty array`);
  }
  for (const item of value) {
    if (typeof item !== "string" || !item.trim()) {
      fail(`${path} contains an empty/non-string value`);
    }
    if (allowed && !allowed.includes(item)) {
      fail(`${path} contains unsupported value ${item}`);
    }
  }
}

/** Validate an incoming filter and return a copy that callers can safely use. */
export function validateFilter(value: unknown): EcommerceFilter {
  const f = object(
    value,
    [
      "gift",
      "materials",
      "materialsAny",
      "categories",
      "genders",
      "colors",
      "sizes",
      "features",
      "price",
      "availableOnly",
    ],
    "filter",
  );
  if (f.gift !== undefined && f.gift !== true) {
    fail("gift must be true");
  }
  if (f.materialsAny !== undefined) {
    list(f.materialsAny, "materialsAny", materials);
  }
  if (f.materials !== undefined) {
    list(f.materials, "materials", materials);
  }
  if (f.categories !== undefined) {
    list(f.categories, "categories", categories);
  }
  if (f.genders !== undefined) {
    list(f.genders, "genders", ["mens", "womens"]);
  }
  if (f.sizes !== undefined) {
    list(f.sizes, "sizes");
  }
  if (f.features !== undefined) {
    list(f.features, "features", features);
  }
  if (f.availableOnly !== undefined && typeof f.availableOnly !== "boolean") {
    fail("availableOnly must be boolean");
  }
  if (f.colors !== undefined) {
    if (!Array.isArray(f.colors) || !f.colors.length) {
      fail("colors must be a nonempty array");
    }
    for (const color of f.colors) {
      const c = object(color, ["kind", "value"], "color");
      if (c.kind !== "group" && c.kind !== "name") {
        fail("color.kind must be group or name");
      }
      if (typeof c.value !== "string" || !c.value.trim()) {
        fail("color.value must be a nonempty string");
      }
    }
  }
  if (f.price !== undefined) {
    const p = object(f.price, ["currency", "min", "max"], "price");
    if (typeof p.currency !== "string" || !/^[A-Z]{3}$/.test(p.currency)) {
      fail("currency must be a three-letter uppercase code");
    }
    if (p.min === undefined && p.max === undefined) {
      fail("price needs a min or max bound");
    }
    for (const key of ["min", "max"] as const) {
      if (p[key] === undefined) {
        continue;
      }
      const b = object(p[key], ["amountMinor", "inclusive"], `price.${key}`);
      if (!Number.isSafeInteger(b.amountMinor) || (b.amountMinor as number) < 0) {
        fail(`price.${key}.amountMinor must be a nonnegative safe integer`);
      }
      if (typeof b.inclusive !== "boolean") {
        fail(`price.${key}.inclusive must be boolean`);
      }
    }
    if (p.min && p.max) {
      const min = p.min as { amountMinor: number; inclusive: boolean };
      const max = p.max as { amountMinor: number; inclusive: boolean };
      if (
        min.amountMinor > max.amountMinor ||
        (min.amountMinor === max.amountMinor && (!min.inclusive || !max.inclusive))
      ) {
        fail("price range is empty");
      }
    }
  }
  return structuredClone(value) as EcommerceFilter;
}
