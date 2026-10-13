import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("tag_catalogue", Path(__file__).with_name("tag_catalogue.py"))
tags = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tags)


def colorway(category="Accessories", description="", fabric=None):
    return {"id": "c1", "handle": "example", "category": category, "taxonomy": {},
        "description": description, "fabricCare": {"fabric": fabric or []}, "variants": [
            {"id": "below", "currency": "USD", "priceMinor": 9999, "available": True},
            {"id": "boundary", "currency": "USD", "priceMinor": 10000, "available": True},
            {"id": "foreign", "currency": "EUR", "priceMinor": 5000, "available": True},
            {"id": "sold", "currency": "USD", "priceMinor": 3000, "available": False}]}


class TagTests(unittest.TestCase):
    def test_gift_is_strict_same_variant_usd_and_stock_is_separate(self):
        c = colorway()
        result = tags.annotate_colorway(c)
        self.assertEqual(result["giftEligibleVariantIds"], ["below", "sold"])
        self.assertEqual(result["availableGiftEligibleVariantIds"], ["below"])
        self.assertEqual(tags.annotate_colorway(colorway("Pants"))["giftEligibleVariantIds"], [])
        self.assertNotIn("tags", c)

    def test_accessory_taxonomy_handles_empty_source_type(self):
        c = colorway("")
        c["taxonomy"] = {"tier1": "Accessories"}
        self.assertIn("gift", tags.annotate_colorway(c)["tags"])

    def test_materials_have_exact_evidence_utf16_offsets_and_percentages(self):
        c = colorway(description="🛍 Crafted from carbon fiber with a cotton cover.", fabric=["92% Recycled Polyester, 8% Spandex"])
        observations = tags.material_evidence(c)
        self.assertEqual({x["material"] for x in observations}, {"carbon-fiber", "cotton", "polyester", "elastane"})
        for x in observations:
            encoded = x["sourceText"].encode("utf-16-le")
            self.assertEqual(encoded[x["start"] * 2:x["end"] * 2].decode("utf-16-le"), x["match"])
        polyester = next(x for x in observations if x["material"] == "polyester")
        self.assertEqual(polyester["percentage"], 92)
        self.assertEqual(polyester["modifiers"], ["recycled"])

    def test_marketing_comparisons_and_color_names_do_not_invent_materials(self):
        c = colorway(description="Silky smooth. Faux leather trim with a cotton-like feel and no wool.")
        c["name"] = "Linen jacket"; c["color"] = "Linen Texture"
        self.assertEqual({x["material"] for x in tags.material_evidence(c)}, {"faux-leather"})
        self.assertEqual(tags.material_evidence(colorway(description="Performance fabric")), [])

    def test_colorways_keep_independent_material_and_gift_labels(self):
        a = colorway(fabric=["100% Cotton"])
        b = colorway("Pants", fabric=["100% Polyester"])
        b["id"] = "c2"; b["handle"] = "second"
        result = tags.build_tags([{"id": "style", "colorways": [a, b]}])[0]
        self.assertIn("gift", result["colorways"][0]["tags"])
        self.assertEqual(result["colorways"][1]["tags"], ["material:polyester"])
        self.assertNotIn("material:polyester", result["colorways"][0]["tags"])

    def test_percentages_are_not_inferred_or_summed_across_fields(self):
        c = colorway(description="Made with organic cotton.", fabric=["70% Cotton, 30% Polyester"])
        cotton = [x for x in tags.material_evidence(c) if x["material"] == "cotton"]
        self.assertEqual([x["percentage"] for x in cotton], [None, 70])
        self.assertEqual(cotton[0]["modifiers"], ["organic"])

    def test_down_requires_composition_not_direction_or_button_down(self):
        c = colorway(description="Dress it up or down with this button down shirt.")
        self.assertEqual(tags.material_evidence(c), [])
        c = colorway(description="Down-filled insulation.", fabric=["100% Duck Down (Insulation)"])
        self.assertEqual({x["material"] for x in tags.material_evidence(c)}, {"down"})
        self.assertEqual(tags.material_evidence(colorway(fabric=["0% Cotton"])), [])


if __name__ == "__main__":
    unittest.main()
