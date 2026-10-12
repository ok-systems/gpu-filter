import { defineConfig } from "vite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { adaptVuoriCatalogue } from "../../packages/catalog-vuori/src/index.ts";

// Build-time projection keeps raw source snapshots out of the browser bundle.
const catalog = JSON.stringify(adaptVuoriCatalogue(JSON.parse(readFileSync(
  new URL("../../data/vuori-catalogue/products.json", import.meta.url), "utf8",
))));
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  resolve: { alias: { "gpu-filter": fileURLToPath(new URL("../../packages/gpu-filter/src/index.ts", import.meta.url)) } },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  plugins: [{
    name: "catalogue-snapshot",
    configureServer(server) {
      server.middlewares.use("/catalogue.json", (_req, res) => {
        res.setHeader("Content-Type", "application/json"); res.end(catalog);
      });
    },
    generateBundle() { this.emitFile({ type: "asset", fileName: "catalogue.json", source: catalog }); },
  }],
});
