#!/usr/bin/env python3
"""Collect public Vuori PDP data; Python standard library plus curl only."""

import argparse
import gzip
import hashlib
import json
import re
import subprocess
import time
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import datetime, timezone
from decimal import Decimal
from html import unescape
from pathlib import Path
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parent
BASE = "https://vuoriclothing.com"
SITEMAP = BASE + "/sitemap.xml"


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def fetch(url):
    # Public pages only, sequential requests, no cookies or credentials.
    result = subprocess.run(
        [
            "curl",
            "--fail",
            "--location",
            "--silent",
            "--show-error",
            "--max-time",
            "40",
            "--retry",
            "2",
            "--retry-delay",
            "2",
            url,
        ],
        check=True,
        capture_output=True,
    )
    return result.stdout


def text(html):
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", html or ""))).strip()


def unique(values):
    return list(dict.fromkeys(v for v in values if v is not None and v != ""))


def tag_values(tags, prefix):
    return unique(t.split("::", 1)[1] for t in tags if t.startswith(prefix + "::"))


def amount(value):
    return None if value is None else int(Decimal(str(value)) * 100)


def money_range(variants):
    currencies = unique(v["currency"] for v in variants)
    if len(currencies) != 1:
        raise ValueError(f"Expected one currency, got {currencies}")
    values = [v["priceMinor"] for v in variants]
    return {"currency": currencies[0], "minMinor": min(values), "maxMinor": max(values)}


def normalize_variant(v, product):
    options = {x["name"]: x["value"] for x in v["selectedOptions"]}
    return {
        "id": v["id"],
        "productId": v["productId"],
        "sku": v.get("sku"),
        "name": v["name"],
        "options": options,
        "color": options.get("Color", product.get("color")),
        "size": options.get("Size"),
        "currency": v["currencyCode"],
        "priceMinor": amount(v["price"]),
        "compareAtPriceMinor": amount(v.get("compareAtPrice")),
        "available": v["availableForSale"],
        "url": urljoin(BASE, product["url"]) + "?variant=" + v["id"].rsplit("/", 1)[-1],
    }


def normalize_product(p, variants, swatches):
    variants = [normalize_variant(v, p) for v in variants if v["productId"] == p["id"]]
    if not variants:
        raise ValueError(f"No variants for {p['handle']}")
    description = p.get("productDescription") or {}
    features = unique(
        (p.get("features") or [])
        + [f.get("title") or f.get("text") for f in description.get("features", [])]
    )
    taxonomy = {f"tier{i}": p.get(f"taxonomyTier{i}") for i in range(1, 6)}

    try:
        taxonomy["tier5"] = json.loads(taxonomy["tier5"]) if taxonomy["tier5"] else []
    except (json.JSONDecodeError, TypeError):
        taxonomy["tier5"] = [taxonomy["tier5"]]
    tags = p.get("tags") or []

    return {
        "id": p["id"],
        "handle": p["handle"],
        "family": p.get("family"),
        "name": p["name"],
        "url": urljoin(BASE, p["url"]),
        "subtitle": p.get("productSubtitle") or p.get("description"),
        "description": text(description.get("text")),
        "descriptionHtml": description.get("text"),
        "category": p.get("type"),
        "taxonomy": taxonomy,
        "gender": tag_values(tags, "gender"),
        "color": p.get("color"),
        "colorGroups": tag_values(tags, "color-group"),
        "sizes": unique(v["size"] for v in variants),
        "availableSizes": unique(v["size"] for v in variants if v["available"]),
        "price": money_range(variants),
        "available": any(v["available"] for v in variants),
        "shoppable": p.get("shoppable"),
        "comingSoon": p.get("comingSoon"),
        "features": features,
        "activities": tag_values(tags, "prod-usage"),
        "fit": p.get("fit"),
        "fitNotes": p.get("fitNotes"),
        "fabricCare": p.get("fabricCare"),
        "liner": p.get("liner"),
        "length": p.get("length"),
        "inseam": p.get("inseam"),
        "marketingCollection": p.get("marketingCollection"),
        "returnPolicy": p.get("returnPolicy"),
        "tags": tags,
        "images": p.get("images") or [],
        "swatchUrl": swatches.get(p.get("color")),
        "options": p.get("options") or [],
        "seo": p.get("seo"),
        "variants": variants,
    }


def normalize_family(raw):
    pdp = raw["pdp"]
    selected = next(p for p in pdp["products"] if p["id"] == pdp["defaultProductId"])
    family = selected.get("family") or selected["handle"]
    members = [p for p in pdp["products"] if (p.get("family") or p["handle"]) == family]
    swatches = {x["value"]: x.get("image") for x in pdp.get("colorImages", [])}
    colorways = [normalize_product(p, pdp["variants"], swatches) for p in members]
    all_variants = [v for p in colorways for v in p["variants"]]
    sd = pdp.get("structuredData") or {}
    reviews = pdp.get("reviewsData") or {}
    rating = reviews.get("average_rating")

    return {
        "id": family,
        "name": selected["name"].split(" | ")[0],
        "brand": (sd.get("brand") or {}).get("name", "Vuori"),
        "url": urljoin(BASE, selected["url"]),
        "description": text((selected.get("productDescription") or {}).get("text")),
        "category": selected.get("type"),
        "gender": unique(g for p in colorways for g in p["gender"]),
        "colors": unique(p["color"] for p in colorways),
        "colorGroups": unique(c for p in colorways for c in p["colorGroups"]),
        "sizes": unique(v["size"] for v in all_variants),
        "price": money_range(all_variants),
        "available": any(v["available"] for v in all_variants),
        "features": unique(f for p in colorways for f in p["features"]),
        "activities": unique(a for p in colorways for a in p["activities"]),
        "rating": float(rating) if rating is not None else None,
        "reviewCount": reviews.get("review_count"),
        "images": next(p["images"] for p in colorways if p["id"] == selected["id"]),
        "colorways": colorways,
        "sizeChart": pdp.get("productSizeChart"),
        "source": {
            "url": raw["sourceUrl"],
            "fetchedAt": raw["fetchedAt"],
            "pageBuildTime": raw["pageBuildTime"],
            "rawFile": f"raw/{selected['handle']}.json.gz",
        },
    }


def extract(payload, url):
    match = re.search(
        r'<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)</script>', payload.decode(), re.S
    )
    if not match:
        raise ValueError("Missing Next.js page data")
    props = json.loads(match.group(1))["props"]["pageProps"]
    pdp = props.get("pdpPageProps")
    if not pdp or not pdp.get("products"):
        raise ValueError("Page has no public product data")
    keys = [
        "defaultProductId",
        "products",
        "variants",
        "options",
        "colorImages",
        "colorOrder",
        "structuredData",
        "productSizeChart",
        "shoeSizeChartCMSData",
    ]
    data = {k: pdp.get(k) for k in keys}
    # Only aggregate review data; exclude individual reviews and reviewer information.
    data["reviewsData"] = {
        k: pdp.get("reviewsData", {}).get(k) for k in ["average_rating", "review_count"]
    }
    # Unrelated recommendations and model metadata are not catalog fields.
    data["products"] = [
        {
            k: v
            for k, v in p.items()
            if k not in ["relatedProducts", "productModelInfo", "amberImageMetadata"]
        }
        for p in pdp["products"]
    ]
    return {
        "sourceUrl": url,
        "fetchedAt": timestamp(),
        "pageBuildTime": props.get("buildTime"),
        "htmlSha256": hashlib.sha256(payload).hexdigest(),
        "pdp": data,
    }


def dump(path, value):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit", type=int, default=100)
    parser.add_argument(
        "--offline",
        action="store_true",
        help="Rebuild using cached sitemap and raw data",
    )
    parser.add_argument(
        "--output-dir", type=Path, default=ROOT, help="Separate snapshot directory"
    )
    parser.add_argument(
        "--allow-partial",
        action="store_true",
        help="Keep all discovered styles when fewer than the requested limit exist",
    )
    parser.add_argument(
        "--max-errors", type=int, default=20, help="Stop after this many failed pages"
    )
    args = parser.parse_args()
    if args.limit < 1:
        parser.error("--limit must be positive")
    root = args.output_dir.resolve()
    (root / "raw").mkdir(parents=True, exist_ok=True)
    started = timestamp()
    sitemap_path = root / "raw" / "sitemap.xml"
    if not args.offline:
        sitemap_path.write_bytes(fetch(SITEMAP))
    urls = unique(
        e.text
        for e in ET.parse(sitemap_path).getroot().iter()
        if e.tag.endswith("loc") and e.text and e.text.startswith(BASE + "/products/")
    )
    products, seen_families, seen_handles, errors = [], set(), set(), []
    requests = 0

    for url in urls:
        handle = url.rsplit("/", 1)[-1]
        if handle in seen_handles or handle == "giftcard":
            continue
        cache = root / "raw" / f"{handle}.json.gz"
        if args.offline and not cache.exists():
            continue
        try:
            if cache.exists():
                with gzip.open(cache, "rt") as f:
                    raw = json.load(f)
            else:
                time.sleep(0.4)
                requests += 1
                raw = extract(fetch(url), url)
                with gzip.open(cache, "wt", encoding="utf-8") as f:
                    json.dump(raw, f, ensure_ascii=False)
            family = normalize_family(raw)
            seen_handles.update(p["handle"] for p in family["colorways"])
            if family["id"] in seen_families:
                continue
            seen_families.add(family["id"])
            products.append(family)
            print(
                f"{len(products):3}/{args.limit} {family['name']} ({len(family['colorways'])} colorways)",
                flush=True,
            )
            if len(products) == args.limit:
                break
        except (
            ValueError,
            KeyError,
            StopIteration,
            subprocess.CalledProcessError,
        ) as error:
            errors.append({"url": url, "error": str(error)})
            print(f"Skipped {handle}: {error}", flush=True)
            if len(errors) >= args.max_errors:
                raise RuntimeError(
                    f"Stopping after {args.max_errors} failures; cached progress is retained"
                )
    if len(products) != args.limit and not args.allow_partial:
        raise RuntimeError(f"Only found {len(products)} of {args.limit} products")
    if not products:
        raise RuntimeError("No products captured; refusing to write an empty snapshot")

    colorways = [p for f in products for p in f["colorways"]]
    variants = [v for p in colorways for v in p["variants"]]

    assert len({f["id"] for f in products}) == len(products)
    assert len({p["id"] for p in colorways}) == len(colorways), "Duplicate colorway IDs"
    assert len({v["id"] for v in variants}) == len(variants), "Duplicate variant IDs"
    assert all(
        v["priceMinor"] >= 0 and isinstance(v["available"], bool) for v in variants
    )
    assert all(p["images"] and p["description"] for p in colorways), (
        "Missing description or images"
    )

    dump(root / "products.json", products)

    dump(
        root / "facets.json",
        {
            "categories": dict(
                sorted(Counter(f["category"] for f in products).items())
            ),
            "genders": unique(g for f in products for g in f["gender"]),
            "colors": sorted(unique(c for f in products for c in f["colors"])),
            "colorGroups": sorted(
                unique(c for f in products for c in f["colorGroups"])
            ),
            "sizes": unique(v["size"] for v in variants),
            "features": sorted(unique(x for f in products for x in f["features"])),
            "activities": sorted(unique(x for f in products for x in f["activities"])),
            "currencies": unique(v["currency"] for v in variants),
        },
    )

    dump(
        root / "manifest.json",
        {
            "schemaVersion": 1,
            "source": BASE,
            "discoveryUrl": SITEMAP,
            "startedAt": started,
            "generatedAt": timestamp(),
            "earliestProductFetch": min(f["source"]["fetchedAt"] for f in products),
            "latestProductFetch": max(f["source"]["fetchedAt"] for f in products),
            "selection": f"First {len(products)} distinct product families in sitemap order (requested up to {args.limit}, excluding giftcard); all family colorways and size variants exposed by each page.",
            "productCount": len(products),
            "colorwayCount": len(colorways),
            "variantCount": len(variants),
            "requestedStyleCount": args.limit,
            "requestedStyleCountReached": len(products) == args.limit,
            "discoveryProductUrlCount": len(urls),
            "discoveryExhausted": len(products) < args.limit,
            "offline": args.offline,
            "availableVariantCount": sum(v["available"] for v in variants),
            "availableStyleCount": sum(f["available"] for f in products),
            "availableColorwayCount": sum(p["available"] for p in colorways),
            "currencies": unique(v["currency"] for v in variants),
            "moneyUnit": "minor units (USD cents)",
            "imageStorage": "Remote source URLs; image files are not downloaded.",
            "requestsThisRun": requests,
            "errors": errors,
            "validation": "Unique family, colorway and variant IDs; non-negative variant prices; boolean availability; product descriptions and images present.",
        },
    )

    print(
        json.dumps(
            {
                "products": len(products),
                "colorways": len(colorways),
                "variants": len(variants),
                "errors": len(errors),
            }
        )
    )


if __name__ == "__main__":
    main()
