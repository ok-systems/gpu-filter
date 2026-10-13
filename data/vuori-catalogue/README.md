# Vuori catalogue snapshot

The expanded capture and auditable gift/material training labels live separately
in [expanded/README.md](expanded/README.md). This original 100-style snapshot
remains the demo/evaluation baseline.

A local catalogue for the gpu-filter demo, collected from public product pages
on `https://vuoriclothing.com`. Discovery uses the public sitemap, not search
results or an authenticated API.

Captured on 12 October 2026: **100 product families, 561 colorways, and 3,859
size variants**, of which 2,659 were available for sale. The snapshot spans 17
source product categories. All captured prices are USD.

## Files

- `products.json`: 100 distinct product families/styles. Each contains the
  colorways and size variants exposed by its source page.
- `facets.json`: categories with family counts, genders, colors, color groups,
  sizes, features, activities, and currencies for parser vocabulary generation.
- `manifest.json`: capture timestamps, counts, selection method, validation,
  and any skipped pages.
- `raw/*.json.gz`: compressed source product data extracted from each page's
  embedded Next.js data. Includes original products, variants, structured data,
  options, color swatches, size charts, and aggregate ratings. Unrelated
  recommendations, model metadata, and individual reviews are excluded.
- `raw/sitemap.xml`: discovery snapshot in its original order.
- `import_catalogue.py`: reproducible importer using Python 3 and `curl`.

## Product structure

Each top-level product has a stable family `id`, name, brand, source URL,
description, category, genders, colors, color groups, sizes, features, activities,
rating, review count, images, price range, size chart, and source provenance.

`colorways` contains the actual Shopify products, including:

- Shopify product ID, handle, family, name, URL, and subtitle.
- Plain text and original HTML description, product type and taxonomy tiers.
- Color name, broad color groups, sizes, and available sizes.
- Price range, availability, shoppable/coming-soon flags.
- Features, activities, fit notes, fabric composition and care instructions,
  liner, length, inseam, marketing collection, return policy, and original tags.
- Image URLs, alt text, aspect ratios, color swatch URL, options, and SEO fields.
- `variants`: Shopify variant ID, parent product ID, SKU, option values,
  color, size, currency, current and comparison price, availability, and URL.

Prices are integer minor units: `priceMinor: 11000` with `currency: "USD"`
means $110.00. Price ranges use `minMinor` and `maxMinor`. No currency conversion
is performed. Comparison prices can equal current prices; this is not a sale.

## Selection and limitations

The importer walks sitemap order and selects the first 100 distinct family IDs,
excluding the gift card page. Once a family is captured, its known colorway
handles are skipped. This avoids counting each color as a separate style.
This is a deterministic sample, not a curated or statistically balanced sample.

Only colorways and variants present in the page payload are included; the
snapshot does not claim to cover every discontinued color or the entire catalog.
Availability is `availableForSale`, not an inventory quantity. Family price
ranges include sold-out variants; filter the actual variants for purchasable
results. Match color, size, price, and availability on the **same variant**.

Product facts are copied from source fields. No inferred waterproofing or other
attributes are added. `null` or empty values mean the source did not supply them.
Family features are the union of colorway features; inspect the selected
colorway when filtering. Ratings are aggregate values attached to the source
page and may span its associated colors.

Image files are **not downloaded**. `images[].src` and `swatchUrl` preserve the
original remote URLs. Prices, stock status, and remote assets can change after
capture; see each product's `source.fetchedAt` and `source.pageBuildTime`.

## Reproduce

From the repository root:

```sh
python3 data/vuori-catalogue/import_catalogue.py --offline
```

This rebuilds and validates the normalized files from saved raw data without
network access. To resume an interrupted import or fetch uncached source pages:

```sh
python3 data/vuori-catalogue/import_catalogue.py
```

Existing raw product files are reused. For a fresh capture, use a separate copy
of this folder without its raw cache, preserving the original snapshot.

The import runs sequentially with a delay between new requests and stops if
repeated failures occur. Validation checks counts, unique IDs, variant prices,
availability values, and product descriptions and image references.
