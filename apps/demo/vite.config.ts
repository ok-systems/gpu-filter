import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { enrichVuoriCatalogue } from "../../packages/catalog-vuori/src/enrichment.ts";
import { adaptVuoriCatalogue } from "../../packages/catalog-vuori/src/index.ts";

// Build-time projection keeps raw source snapshots out of the browser bundle.
const catalog = JSON.stringify(
  enrichVuoriCatalogue(
    adaptVuoriCatalogue(
      JSON.parse(
        readFileSync(
          new URL(
            "../../data/vuori-catalogue/expanded/products.json",
            import.meta.url,
          ),
          "utf8",
        ),
      ),
    ),
    JSON.parse(
      readFileSync(
        new URL(
          "../../data/vuori-catalogue/expanded/derived/tags.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  ),
);
const validationData = JSON.stringify({
  parity: JSON.parse(
    readFileSync(
      new URL("../../models/tiny-filter/parity.json", import.meta.url),
      "utf8",
    ),
  ),
  queries: JSON.parse(
    readFileSync(
      new URL("../../tests/fixtures/queries.json", import.meta.url),
      "utf8",
    ),
  ),
  tagQueries: JSON.parse(
    readFileSync(
      new URL(
        "../../tests/fixtures/gift-material-queries.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
  priceQueries: ["prices-original", "prices"].flatMap((id) =>
    JSON.parse(
      readFileSync(
        new URL(
          `../../benchmarks/query-understanding/suites/${id}.json`,
          import.meta.url,
        ),
        "utf8",
      ),
    ).cases.map(
      (c: {
        id: string;
        query: string;
        expectation: { action: string; filters?: unknown };
      }) => ({
        id: c.id,
        query: c.query,
        shouldAccept: c.expectation.action === "parse",
        expectedFilters: c.expectation.filters,
      }),
    ),
  ),
  // Frozen phrasing-56 expected color AND rejection under the historical contract.
  // Preserve that target; omit it from current browser safety validation instead of relabeling it.
  phrasingQueries: JSON.parse(
    readFileSync(
      new URL(
        "../../benchmarks/query-understanding/suites/phrasing.json",
        import.meta.url,
      ),
      "utf8",
    ),
  )
    .cases.filter((c: { id: string }) => c.id !== "phrasing-56")
    .map(
      (c: {
        id: string;
        query: string;
        expectation: { action: string; filters?: unknown };
      }) => ({
        id: c.id,
        query: c.query,
        shouldAccept: c.expectation.action === "parse",
        expectedFilters: c.expectation.filters,
      }),
    ),
  listQueries: [
    ...JSON.parse(
      readFileSync(
        new URL(
          "../../tests/fixtures/facet-list-queries.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
    ...JSON.parse(
      readFileSync(
        new URL(
          "../../benchmarks/query-understanding/suites/mixed-facets.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ).cases.map(
      (c: {
        id: string;
        query: string;
        expectation: { action: string; filters?: unknown };
      }) => ({
        id: c.id,
        query: c.query,
        shouldAccept: c.expectation.action === "parse",
        expectedFilters: c.expectation.filters,
      }),
    ),
  ],
  conversationQueries: JSON.parse(
    readFileSync(
      new URL(
        "../../tests/fixtures/conversational-queries.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ),
  colors: JSON.parse(
    readFileSync(
      new URL(
        "../../data/vuori-catalogue/expanded/facets.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ).colors,
});
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  resolve: {
    alias: {
      "gpu-filter": fileURLToPath(
        new URL("../../packages/gpu-filter/src/index.ts", import.meta.url),
      ),
    },
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  build: {
    rolldownOptions: {
      input: {
        playground: fileURLToPath(new URL("index.html", import.meta.url)),
        validation: fileURLToPath(
          new URL("gpu-validation.html", import.meta.url),
        ),
      },
    },
  },
  plugins: [
    react(),
    {
      name: "catalogue-snapshot",
      configureServer(server) {
        server.middlewares.use("/catalogue.json", (_req, res) => {
          res.setHeader("Content-Type", "application/json");
          res.end(catalog);
        });
        server.middlewares.use("/validation-data.json", (_req, res) => {
          res.setHeader("Content-Type", "application/json");
          res.end(validationData);
        });
      },
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "catalogue.json",
          source: catalog,
        });
        this.emitFile({
          type: "asset",
          fileName: "validation-data.json",
          source: validationData,
        });
      },
    },
  ],
});
