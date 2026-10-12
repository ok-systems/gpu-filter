# Local browser demo

From the repository root:

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. `npm run build:demo` produces the static site in
`apps/demo/dist`; `npm run build` also builds the importable library.

## Boundaries

- `src/main.ts`: DOM rendering, local submission, cards, examples, pagination,
  and inspection panels. Imports `parse` from `gpu-filter`.
- `src/style.css`: visual styling and responsive layouts.
- `vite.config.ts`: adapts the saved Vuori snapshot at build/startup and serves
  or emits `catalogue.json`. Full raw snapshots are not copied.
- Library packages: parsing and matching. No parsing rules live in the UI.

The catalog loads once; queries are parsed and matched in the browser. Images
and Google Fonts load remotely. There is no query service, database, telemetry,
or inference server.

The backend selector lets visitors select unavailable model backends and inspect
their explicit diagnostic. Actual-backend reporting remains visible. Rules
timings include API setup and are separate from matching; they are not GPU
benchmarks. Source spans expose original offsets and associated filter fields.

Cards use the representative matching colorway's image, variant price, and
matching sizes. Other matching colors/lengths stay in the result rather than
blending sizes across colors. Twelve cards render initially; "Show more" reveals
the next twelve.
