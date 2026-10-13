# Local browser demo

From the repository root:

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. `npm run build:demo` produces the static site in
`apps/demo/dist`; `npm run build` also builds the importable library.

## Boundaries

The active demo uses the 753-style expanded source capture and joins the derived
gift/material labels at build time. Default query: `Please find grey pants over $50 but under $200, thanks.`,
running v0.6.1 on WebGPU. Material presence includes blends/components; qualifiers
such as exact percentages or mandatory blends require clarification.

- `src/main.tsx`: React entry point.
- `src/App.tsx`: page composition.
- `src/hooks/useCatalogue.ts`: snapshot loading and catalogue metadata.
- `src/hooks/useProductSearch.ts`: debounced local inference, matching, stale-request
  protection and pagination. Imports `parse` from `gpu-filter`.
- `src/components/`: query highlighting, search form, inspection, examples,
  product cards and copyable code sample.
- `src/examples.ts`: curated example content and display highlights.
- `src/format.ts`: display formatting for prices, filters and timing.
- `src/style.css`: visual styling and responsive layouts.
- `vite.config.ts`: adapts the saved Vuori snapshot at build/startup and serves
  or emits `catalogue.json`. Full raw snapshots are not copied.
- Library packages: parsing and matching. No parsing rules live in the UI.

The catalog loads once; queries are parsed and matched in the browser. Images
and Google Fonts load remotely. There is no query service, database, telemetry,
or inference server.

The demo defaults to the trained WebGPU model. Manifest and weights load locally
on first use; every learned layer runs in WGSL and decoding stays in the browser.
The selector also offers CPU, rules and auto (rules). WebGPU failures return an
explicit unavailable diagnostic and require a manual backend choice.
Actual-backend/model reporting remains visible. Rules
timings include API setup and are separate from matching; they are not GPU
benchmarks. Source spans expose original offsets and associated filter fields.
Learned timings include total parsing and model inference separately. GPU model
time includes submission/readback; it is not pure device execution time. Current
coverage and rejection behavior are documented in `docs/cpu-parser.md`.

Open `/gpu-validation.html` and run the explicit validation button to verify
GPU/CPU/PyTorch parity, the original, gift/material and conversational queries, concurrency, bad input,
and runtime disposal/recreation. The page and its separate validation data are
included in the static build; playground searches do not load validation data.
See `docs/webgpu-parser.md`.

Cards use the representative matching colorway's image, variant price, and
matching sizes. Other matching colors/lengths stay in the result rather than
blending sizes across colors. Twelve cards render initially; "Show more" reveals
the next twelve.

Conversational grammar and current evaluation: `docs/facet-lists.md`.

Training: `training/README.md`. The validation
page also checks the frozen 60-query phrasing suite.

Explicit price grammar and bounds: `training/grammar.md`. GPU validation includes both
price suites, with independent and regression provenance in the benchmark area.
