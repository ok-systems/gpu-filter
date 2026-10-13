import type { ParseOutput } from "gpu-filter";
import type { EcommerceFilter } from "../../../packages/core/src/types.ts";

export function money(amount: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 100 ? 2 : 0,
  }).format(amount / 100);
}

export function safeUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function filterLabels(filters: EcommerceFilter) {
  return Object.entries(filters).map(([field, value]) => {
    let label: string;
    if (field === "price") {
      const price = filters.price!;
      label = [
        price.min &&
          `${price.min.inclusive ? "≥" : ">"} ${money(price.min.amountMinor, price.currency)}`,
        price.max &&
          `${price.max.inclusive ? "≤" : "<"} ${money(price.max.amountMinor, price.currency)}`,
      ]
        .filter(Boolean)
        .join(" · ");
    } else if (field === "colors")
      label = filters.colors!.map((color) => color.value).join(" or ");
    else if (field === "gift") label = "Gift eligible";
    else if (field === "availableOnly")
      label = value ? "In stock" : "Including sold out";
    else
      label = (value as string[]).join(
        field === "materials"
          ? " and "
          : ["categories", "materialsAny"].includes(field)
            ? " or "
            : ", ",
      );
    return { field, label };
  });
}

export function backendLabel(backend: ParseOutput["backend"]) {
  switch (backend) {
    case "webgpu":
      return "WebGPU model";
    case "cpu":
      return "CPU model";
    case "rules":
      return "Rules baseline";
    default:
      return "No inference";
  }
}

export function searchTiming(output: ParseOutput, matchMs: number) {
  if (output.status === "unavailable") return "No inference performed";
  const parse = `${output.timing.parseMs.toFixed(1)} ms parse`;
  if (output.status !== "ok") return `${parse} · matching withheld`;
  const model =
    output.timing.inferenceMs === undefined
      ? ""
      : ` (${output.timing.inferenceMs.toFixed(1)} ms model)`;
  return `${parse}${model} · ${matchMs.toFixed(1)} ms match`;
}
