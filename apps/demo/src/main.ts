import { parse } from "gpu-filter";
import type { Backend, ParseOutput } from "gpu-filter";
import { matchCatalog } from "../../../packages/core/src/matcher.ts";
import type {
  CatalogProduct,
  ProductMatch,
} from "../../../packages/core/src/types.ts";
import "./style.css";

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element ${id}`);
  return node as T;
}
const input = element<HTMLInputElement>("query");
const backend = element<HTMLSelectElement>("backend");
const results = element("results");
const more = element<HTMLButtonElement>("load-more");
let catalog: CatalogProduct[] = [];
let colors: string[] = [];
let matches: ProductMatch[] = [];
let visible = 12;
let revision = 0;
let debounce: ReturnType<typeof setTimeout> | undefined;
let codeRevision = 0;
const highlight = element("query-highlight");

function syncHighlightScroll() {
  highlight.scrollLeft = input.scrollLeft;
}
function renderQuery(output?: ParseOutput) {
  highlight.replaceChildren();
  let cursor = 0;
  const query = input.value;
  for (const span of [...(output?.spans ?? [])].sort(
    (a, b) => a.start - b.start,
  )) {
    if (
      span.role === "ignored" ||
      span.start < cursor ||
      span.end > query.length ||
      span.end <= span.start
    )
      continue;
    highlight.append(document.createTextNode(query.slice(cursor, span.start)));
    const mark = node(
      "mark",
      query.slice(span.start, span.end),
      `role-${span.role}`,
    );
    highlight.append(mark);
    cursor = span.end;
  }
  highlight.append(document.createTextNode(query.slice(cursor)));
  syncHighlightScroll();
}
function renderCode(output: ParseOutput) {
  const code = document.querySelector<HTMLPreElement>(".api-code")!;
  code.replaceChildren();
  codeRevision++;
  element("copy-code").textContent = "Copy code";
  const append = (text: string, className = "") =>
    code.append(node("span", text, className));
  append("import ", "code-keyword");
  append("{ parse } ");
  append("from ", "code-keyword");
  append('"gpu-filter"', "code-string");
  append(";\n\n");
  append("const ", "code-keyword");
  append("result = ");
  append("await ", "code-keyword");
  append("parse(\n  ");
  append(JSON.stringify(input.value), "code-string");
  append(",\n  { backend: ");
  append(JSON.stringify(output.requestedBackend), "code-string");
  append(", currency: ");
  append('"USD"', "code-string");
  append(" },\n);\n\n");
  append("// The filters extracted from your phrase\n", "code-comment");
  append("result.filters; ");
  append("// " + JSON.stringify(output.filters) + "\n", "code-comment");
  append("result.spans;   ");
  append("// Tokens with their source positions\n", "code-comment");
  append("result.diagnostics;");
}

function node(tag: string, text: string, className = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = className;
  return el;
}
function money(amount: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: amount % 100 ? 2 : 0,
  }).format(amount / 100);
}
function safeUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : undefined;
  } catch {
    return;
  }
}
function renderProducts() {
  results.replaceChildren();
  for (const match of matches.slice(0, visible)) {
    const { variant, image, color } = match.display;
    const card = node("article", "", "product-card");
    const link = document.createElement("a");
    link.className = "product-image";
    link.href = safeUrl(variant.url) ?? "#";
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.setAttribute("aria-label", `View ${match.name} in ${color} on Vuori`);
    if (image && safeUrl(image.url)) {
      const img = document.createElement("img");
      img.src = image.url;
      img.alt = `${match.name} in ${color}`;
      img.loading = "lazy";
      img.decoding = "async";
      img.addEventListener(
        "error",
        () => {
          link.replaceChildren(
            node("span", "Image unavailable", "image-fallback"),
          );
        },
        { once: true },
      );
      link.append(img);
    } else link.append(node("span", "Image unavailable", "image-fallback"));
    const detail = node("div", "", "product-detail");
    const title = node("h3", match.name);
    const price = node(
      "span",
      money(variant.priceMinor, variant.currency),
      "product-price",
    );
    const row = node("div", "", "product-title");
    row.append(title, price);
    const selected = match.colorways.find(
      (c) => c.id === match.display.colorwayId,
    )!;
    const sizes = [
      ...new Set(selected.variants.map((v) => v.size).filter(Boolean)),
    ];
    detail.append(
      row,
      node("p", color, "product-color"),
      node(
        "p",
        `${variant.available ? "Available" : "Sold out"} · ${sizes.join(" / ")}`,
        "product-sizes",
      ),
    );
    if (match.colorways.length > 1)
      detail.append(
        node(
          "p",
          `+ ${match.colorways.length - 1} other matching options`,
          "other-colors",
        ),
      );
    card.append(link, detail);
    results.append(card);
  }
  more.hidden = visible >= matches.length;
  more.textContent = `Show more matches (${Math.min(12, matches.length - visible)})`;
}
function renderFilters(output: ParseOutput) {
  const chips = element("filter-chips");
  chips.replaceChildren();
  for (const [field, value] of Object.entries(output.filters)) {
    let label: string;
    if (field === "price") {
      const price = output.filters.price!;
      label = [
        price.min &&
          `${price.min.inclusive ? "≥" : ">"} ${money(price.min.amountMinor, price.currency)}`,
        price.max &&
          `${price.max.inclusive ? "≤" : "<"} ${money(price.max.amountMinor, price.currency)}`,
      ]
        .filter(Boolean)
        .join(" · ");
    } else if (field === "colors")
      label = output.filters.colors!.map((c) => c.value).join(" or ");
    else if (field === "categories") label = (value as string[]).join(" or ");
    else if (field === "materialsAny") label = (value as string[]).join(" or ");
    else if (field === "materials") label = (value as string[]).join(" and ");
    else if (field === "gift") label = "Gift eligible";
    else if (field === "availableOnly")
      label = value ? "In stock" : "Including sold out";
    else label = (value as string[]).join(", ");
    const chip = node("span", label, "filter-chip");
    chip.title = field;
    chips.append(chip);
  }
  element("filter-json").textContent = JSON.stringify(output.filters, null, 2);
  element("output-json").textContent = JSON.stringify(output, null, 2);
  element("actual-backend").textContent =
    output.backend?.toUpperCase() ?? "NOT RUN";
  element("stage-label").textContent =
    output.backend === "webgpu"
      ? "WebGPU model"
      : output.backend === "cpu"
        ? "CPU model"
        : output.backend === "rules"
          ? "Rules baseline"
          : "No inference";
  element("model-details").textContent = output.model
    ? `${output.model.id} v${output.model.version} · ${output.model.parameters.toLocaleString()} learned parameters · ${(output.model.downloadBytes / 1000).toFixed(1)} KB model assets. Runs locally on ${output.backend === "webgpu" ? "WebGPU" : "CPU"}.`
    : output.backend === "rules"
      ? "The deterministic rules baseline is selected. Choose WebGPU or CPU model to run the trained weights locally."
      : "No successful model inference was returned. Choose CPU or rules if WebGPU is unavailable.";
  renderQuery(output);
  renderCode(output);
  const spans = element("spans");
  spans.replaceChildren();
  for (const span of output.spans) {
    const chip = node("span", span.text, `span-token role-${span.role}`);
    chip.title = `${span.role}${span.field ? ` → ${span.field}` : ""} · [${span.start}, ${span.end})`;
    const role = node("small", span.role);
    chip.append(role);
    spans.append(chip);
  }
  if (!output.spans.length)
    spans.append(node("p", "No parsing was performed.", "inspector-hint"));
}
async function search() {
  clearTimeout(debounce);
  const current = ++revision;
  const query = input.value;
  document
    .querySelectorAll<HTMLButtonElement>("[data-query]")
    .forEach((button) => {
      button.setAttribute(
        "aria-pressed",
        String(button.dataset.query === query),
      );
    });
  const button = element<HTMLButtonElement>("search-button");
  button.disabled = true;
  results.setAttribute("aria-busy", "true");
  try {
    const output = await parse(query, {
      backend: backend.value as Backend,
      currency: "USD",
      namedColors: colors,
    });
    if (current !== revision || query !== input.value) return;
    renderFilters(output);
    const diagnostics = element("diagnostics");
    diagnostics.replaceChildren();
    diagnostics.hidden = !output.diagnostics.length;
    for (const d of output.diagnostics)
      diagnostics.append(node("p", d.message, `diagnostic-${d.severity}`));
    visible = 12;
    const started = performance.now();
    matches =
      output.status === "ok" ? matchCatalog(catalog, output.filters) : [];
    element("timing").textContent =
      output.status === "unavailable"
        ? "No inference performed"
        : output.status === "ok"
          ? `${output.timing.parseMs.toFixed(1)} ms parse${output.timing.inferenceMs !== undefined ? ` (${output.timing.inferenceMs.toFixed(1)} ms model)` : ""} · ${(performance.now() - started).toFixed(1)} ms match`
          : `${output.timing.parseMs.toFixed(1)} ms parse · matching withheld`;
    element("result-title").textContent =
      output.status === "ok"
        ? `${matches.length} matching styles`
        : output.status === "unavailable"
          ? "Model runtime unavailable"
          : "Let's clarify that query";
    renderProducts();
    if (!matches.length)
      results.append(
        node(
          "div",
          output.status === "unavailable"
            ? "Choose CPU model or rules to continue."
            : output.status !== "ok"
              ? "Adjust the query or choose the rules baseline to continue."
              : "No variants match all these filters. Try another size, color, or price limit.",
          "empty-state",
        ),
      );
  } catch (error) {
    if (current !== revision || query !== input.value) return;
    more.hidden = true;
    results.replaceChildren(
      node(
        "div",
        error instanceof Error ? error.message : "Search failed.",
        "empty-state",
      ),
    );
  } finally {
    if (current === revision) {
      button.disabled = false;
      results.setAttribute("aria-busy", "false");
    }
  }
}
element<HTMLFormElement>("search-form").addEventListener("submit", (e) => {
  e.preventDefault();
  void search();
});
input.addEventListener("input", () => {
  revision++;
  renderQuery();
  element("filter-chips").replaceChildren();
  element("diagnostics").hidden = true;
  element("timing").textContent = "Updating…";
  results.setAttribute("aria-busy", "true");
  clearTimeout(debounce);
  debounce = setTimeout(() => void search(), 250);
});
input.addEventListener("scroll", syncHighlightScroll);
input.addEventListener("keyup", syncHighlightScroll);
input.addEventListener("click", syncHighlightScroll);
element<HTMLButtonElement>("copy-code").addEventListener("click", async () => {
  const button = element<HTMLButtonElement>("copy-code");
  const copiedRevision = codeRevision;
  try {
    await navigator.clipboard.writeText(
      document.querySelector(".api-code")!.textContent!,
    );
    if (copiedRevision === codeRevision) button.textContent = "Copied!";
  } catch {
    button.textContent = "Select code to copy";
  }
});
renderQuery();
backend.addEventListener("change", () => void search());
document
  .querySelectorAll<HTMLButtonElement>("[data-query]")
  .forEach((button) => {
    button.disabled = true;
    button.addEventListener("click", () => {
      input.value = button.dataset.query!;
      input.scrollLeft = 0;
      renderQuery();
      void search();
    });
  });
more.addEventListener("click", () => {
  visible += 12;
  renderProducts();
});
try {
  const response = await fetch("./catalogue.json");
  if (!response.ok)
    throw new Error(`Catalog request failed (${response.status})`);
  catalog = await response.json();
  colors = [
    ...new Set(catalog.flatMap((p) => p.colorways.map((c) => c.color))),
  ];
  const colorways = catalog.flatMap((p) => p.colorways);
  element("catalog-stats").textContent =
    `${catalog.length} styles  /  ${colorways.length} colorways  /  ${colorways.flatMap((c) => c.variants).length.toLocaleString()} variants`;
  input.disabled = false;
  element<HTMLButtonElement>("search-button").disabled = false;
  document
    .querySelectorAll<HTMLButtonElement>("[data-query]")
    .forEach((button) => (button.disabled = false));
  await search();
} catch (error) {
  element("result-title").textContent = "Catalog could not load";
  results.replaceChildren(
    node(
      "div",
      error instanceof Error ? error.message : "Please reload the page.",
      "empty-state",
    ),
  );
  results.setAttribute("aria-busy", "false");
}
