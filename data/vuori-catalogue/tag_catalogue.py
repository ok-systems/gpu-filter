#!/usr/bin/env python3
"""Derive auditable gift/material labels without altering captured source facts."""

import argparse
import hashlib
import json
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

POLICY_VERSION = 1
ACCESSORY_TYPES = {"accessories", "bags", "headwear", "shoes"}

# Exact stated terms only. Keep polyamide/nylon and rayon/viscose distinct.
MATERIALS = {
    "cotton": r"cotton",
    "polyester": r"polyester",
    "polyamide": r"polyamide",
    "nylon": r"nylon",
    "elastane": r"elastane|spandex|lycra",
    "linen": r"linen",
    "wool": r"(?:merino\s+)?wool",
    "cashmere": r"cashmere",
    "acrylic": r"acrylic",
    "cupro": r"cupro",
    "neoprene": r"neoprene",
    "down": r"(?:duck\s+|goose\s+)?down",
    "elastomultiester": r"elastomultiester",
    "lenzing-ecovero": r"(?:lenzing\s+)?ecovero",
    "silk": r"silk",
    "hemp": r"hemp",
    "bamboo": r"bamboo",
    "modal": r"modal",
    "lyocell": r"lyocell",
    "viscose": r"viscose",
    "rayon": r"rayon",
    "tencel": r"tencel",
    "stainless-steel": r"stainless\s+steel",
    "carbon-fiber": r"carbon\s+fib(?:er|re)",
    "polypropylene": r"polypropylene",
    "polyurethane": r"polyurethane|PU",
    "eva": r"EVA|ethylene[- ]vinyl\s+acetate",
    "rubber": r"(?:natural\s+)?rubber",
    "foam": r"foam",
    "microsuede": r"microsuede",
    "suede": r"suede",
    "faux-leather": r"(?:faux|vegan|synthetic|artificial)\s+leather",
    "leather": r"leather",
    "tyvek": r"tyvek",
    "cork": r"cork",
    "aluminum": r"alumin(?:um|ium)",
    "wood": r"wood",
    "paper": r"paper",
}

PATTERNS = {
    material: re.compile(r"\b(?:" + pattern + r")\b", re.I)
    for material, pattern in MATERIALS.items()
}


def utf16_offset(value):
    return len(value.encode("utf-16-le")) // 2


def material_evidence(colorway):
    fields = [("description", colorway.get("description") or "")]
    fabric = (colorway.get("fabricCare") or {}).get("fabric") or []
    if isinstance(fabric, str):
        fields.append(("fabricCare.fabric", fabric))
    else:
        fields += [
            (f"fabricCare.fabric[{i}]", value)
            for i, value in enumerate(fabric)
            if isinstance(value, str)
        ]
    observations = []
    for field, value in fields:
        for material, pattern in PATTERNS.items():
            for match in pattern.finditer(value):
                before = value[max(0, match.start() - 50) : match.start()]
                after = value[match.end() : match.end() + 30]
                if (
                    material == "down"
                    and field == "description"
                    and match.group().casefold() == "down"
                ):
                    # "Button down" and "dress it down" are not feather composition.
                    if not re.match(
                        r"[- ](?:fill(?:ed)?|insulation|feathers|padding)\b",
                        after,
                        re.I,
                    ) and not re.search(r"\d+\s*%\s*$", before):
                        continue
                # Marketing comparisons are not statements of actual composition.
                if re.search(
                    r"(?:faux|vegan|synthetic|artificial)\s+$", before, re.I
                ) and material in {"leather", "suede"}:
                    continue
                if re.match(r"[- ](?:like|look|inspired|feel)\b", after, re.I):
                    continue
                if re.search(
                    r"(?:looks? like|feels? like|instead of|free of|no|without)\s+$",
                    before,
                    re.I,
                ):
                    continue
                percent = re.search(
                    r"(\d+(?:\.\d+)?)\s*%\s*(?:(?:recycled|organic|reclaimed)\s+)*$",
                    before,
                    re.I,
                )
                modifiers = []
                for modifier in ("recycled", "organic", "reclaimed"):
                    if re.search(r"\b" + modifier + r"\s+$", before, re.I):
                        modifiers.append(modifier)
                if percent and float(percent.group(1)) == 0:
                    continue
                observations.append(
                    {
                        "material": material,
                        "sourceField": field,
                        "sourceText": value,
                        "match": match.group(),
                        "start": utf16_offset(value[: match.start()]),
                        "end": utf16_offset(value[: match.end()]),
                        "percentage": float(percent.group(1))
                        if percent and float(percent.group(1)) <= 100
                        else None,
                        "modifiers": modifiers,
                    }
                )
    return observations


def accessory_evidence(colorway):
    evidence = []
    category = colorway.get("category") or ""
    if category.strip().casefold() in ACCESSORY_TYPES:
        evidence.append({"sourceField": "category", "value": category})
    for tier in ("tier1", "tier3"):
        value = (colorway.get("taxonomy") or {}).get(tier)
        if isinstance(value, str) and value.strip().casefold() == "accessories":
            evidence.append({"sourceField": f"taxonomy.{tier}", "value": value})
    return evidence


def annotate_colorway(colorway):
    accessory = accessory_evidence(colorway)
    materials = material_evidence(colorway)
    material_tags = sorted(
        {"material:" + observation["material"] for observation in materials}
    )
    qualifying = [
        v["id"]
        for v in colorway["variants"]
        if accessory and v["currency"] == "USD" and 0 <= v["priceMinor"] < 10000
    ]
    available_qualifying = [
        v["id"]
        for v in colorway["variants"]
        if v["id"] in qualifying and v["available"]
    ]
    return {
        "id": colorway["id"],
        "handle": colorway["handle"],
        "tags": (["gift"] if qualifying else []) + material_tags,
        "accessoryEvidence": accessory,
        "materials": materials,
        "giftEligibleVariantIds": qualifying,
        "availableGiftEligibleVariantIds": available_qualifying,
    }


def build_tags(products):
    return [
        {
            "id": family["id"],
            "colorways": [annotate_colorway(c) for c in family["colorways"]],
        }
        for family in products
    ]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--catalogue", type=Path, default=Path(__file__).resolve().parent / "expanded"
    )
    args = parser.parse_args()
    root = args.catalogue.resolve()
    source_bytes = (root / "products.json").read_bytes()
    products = json.loads(source_bytes)
    families = build_tags(products)
    output = root / "derived"
    output.mkdir(exist_ok=True)
    (output / "tags.json").write_text(
        json.dumps(families, indent=2, ensure_ascii=False) + "\n"
    )
    tagged = {c["id"]: c for family in families for c in family["colorways"]}
    material_counts = Counter()
    rows = []
    for family in products:
        for c in family["colorways"]:
            tags = tagged[c["id"]]
            material_counts.update(
                {observation["material"] for observation in tags["materials"]}
            )
            variants = [
                {
                    "id": v["id"],
                    "size": v["size"],
                    "currency": v["currency"],
                    "priceMinor": v["priceMinor"],
                    "available": v["available"],
                    "tags": (
                        ["gift"] if v["id"] in tags["giftEligibleVariantIds"] else []
                    )
                    + [t for t in tags["tags"] if t.startswith("material:")],
                }
                for v in c["variants"]
            ]
            rows.append(
                {
                    "id": c["id"],
                    "styleId": family["id"],
                    "name": c["name"],
                    "category": c["category"],
                    "taxonomy": c["taxonomy"],
                    "gender": c["gender"],
                    "color": c["color"],
                    "colorGroups": c["colorGroups"],
                    "features": c["features"],
                    "activities": c["activities"],
                    "price": c["price"],
                    "available": c["available"],
                    "sizes": c["sizes"],
                    "availableSizes": c["availableSizes"],
                    "description": c["description"],
                    "fabricCare": c["fabricCare"],
                    "tags": tags["tags"],
                    "materials": tags["materials"],
                    "accessoryEvidence": tags["accessoryEvidence"],
                    "giftEligibleVariantIds": tags["giftEligibleVariantIds"],
                    "availableGiftEligibleVariantIds": tags[
                        "availableGiftEligibleVariantIds"
                    ],
                    "variants": variants,
                    "source": {**family["source"], "colorwayUrl": c["url"]},
                }
            )

    rows_bytes = (
        "\n".join(json.dumps(row, ensure_ascii=False) for row in rows) + "\n"
    ).encode()
    (output / "training-products.jsonl").write_bytes(rows_bytes)

    manifest = {
        "schemaVersion": 1,
        "policyVersion": POLICY_VERSION,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "sourceFile": "../products.json",
        "sourceSha256": hashlib.sha256(source_bytes).hexdigest(),
        "taggerFile": "../../tag_catalogue.py",
        "taggerSha256": hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
        "materialAllowlist": sorted(MATERIALS),
        "trainingProductsSha256": hashlib.sha256(rows_bytes).hexdigest(),
        "offsetUnit": "UTF-16; relative to sourceText",
        "styleCount": len(products),
        "colorwayCount": len(rows),
        "variantCount": sum(len(row["variants"]) for row in rows),
        "giftStyleCount": sum(
            any("gift" in c["tags"] for c in f["colorways"]) for f in families
        ),
        "giftColorwayCount": sum("gift" in c["tags"] for c in rows),
        "giftVariantCount": sum(len(c["giftEligibleVariantIds"]) for c in rows),
        "availableGiftVariantCount": sum(
            len(c["availableGiftEligibleVariantIds"]) for c in rows
        ),
        "availableGiftStyleCount": sum(
            any(c["availableGiftEligibleVariantIds"] for c in f["colorways"])
            for f in families
        ),
        "colorwaysWithMaterials": sum(bool(c["materials"]) for c in rows),
        "materialColorwayCounts": dict(sorted(material_counts.items())),
        "policies": {
            "gift": "Explicit Accessories taxonomy or source category Accessories/Bags/Headwear/Shoes AND the same variant has a current USD price strictly below 10000 cents; stock is independent.",
            "materials": "Explicit allowlisted material terms in description and fabricCare.fabric only; keep original evidence, source path, UTF-16 match offsets, explicit percentages and modifiers. No names, colors, images, care instructions or brand-based inference.",
            "summaryScope": "Colorway gift tag means at least one qualifying variant; qualifying IDs are explicit. Material tags apply to that colorway only. No family union is applied to variants.",
        },
        "sourceProductsUnmodified": True,
        "modelRetrained": False,
    }
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")

    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
