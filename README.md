# gpu-filter

Turn natural-language clothing searches into structured Algolia filters with a small
model running in the browser. 

## 1. Install dependencies — first time only
npm ci
python3.12 -m venv .venv
.venv/bin/python -m pip install -r training/requirements-lock.txt

## 2. Gather catalogue data and derive gift/material tags
npm run catalogue:expand
npm run catalogue:tag
npm run test:catalogue-tags

## 3. Generate labeled training data
npm run generate:training

## 4. Train and validate the model
npm run train:model
npm run test:model
npm run check

## 5. Build the API and demo
npm run build

## 6. Run the demo locally
npm run dev

## Library API

Build the local workspace package with `npm run build:api`, then import it by
its final package name:

```ts
import { parse } from "gpu-filter";

const result = await parse("cotton gifts under $100", {
  backend: "webgpu",
  currency: "USD",
});

console.log(result.filters);
console.log(result.diagnostics);
console.log(result.spans);
console.log(result.backend);
```


```mermaid
flowchart TD
    A["Vuori sitemap and product pages"] --> B["Capture data<br/>npm run catalogue:expand"]
    B --> C["Cached raw data<br/>raw/*.json.gz"]
    C --> D["Normalize product data<br/>products.json · facets.json"]

    D --> E["Extract gift and material tags<br/>npm run catalogue:tag"]
    E --> F["Tagged product corpus and evidence<br/>tags.json · training-products.jsonl"]
    E --> G["Validate tagging rules<br/>npm run test:catalogue-tags"]

    F --> H["Generate synthetic search queries<br/>npm run generate:training"]
    I["Reserved benchmark query hashes"] --> H
    H --> J["Annotate token roles and split examples<br/>train · validation · test"]
    J --> K["Build vocabulary and record hashes<br/>contract.json · manifest.json · JSONL"]

    K --> L["Train PyTorch token classifier<br/>npm run train:model"]
    L --> M["Select checkpoint by validation score<br/>then evaluate the test split"]
    M --> N["Export model<br/>weights.bin · manifest.json<br/>parity.json · training-report.json"]

    N --> O["Validate export and runtime<br/>npm run test:model<br/>npm run check"]
    O --> P["Build API and demo<br/>npm run build"]
    D --> P
    F --> P
    P --> Q["Browser demo<br/>apps/demo/dist/"]
    Q --> R["JavaScript tokenizes queries<br/>CPU or WebGPU runs the model"]
```
