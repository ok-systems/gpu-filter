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
