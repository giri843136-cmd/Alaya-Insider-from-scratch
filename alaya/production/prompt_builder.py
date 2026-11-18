#!/usr/bin/env python3
"""Build row-accurate Google Flow prompts from alaya_category_image_prompts_v2_GOOGLE_FLOW_READY.csv.

Why this exists: the CSV row is the source of truth (master prompt section 1), and the
composition numbers per asset type are hard spec, not taste:

  category_card     1200x900  1 hero + 2-4 supporting, centred slightly right, 10% margin,
                              calm bottom-left for caption, product dominant
  subcategory_thumb  800x800  1-4 products filling ~70% of frame, even 15% margin,
                              clean seamless sweep tinted with the accent, readable at 120px
  category_banner   2400x600  products right third, left two thirds clear
  department_banner 2400x800  products right 55%, left 40% calm

Earlier renders failed because the person filled the frame and the products sat small at the
edge: that is a magazine lifestyle portrait, not an e-commerce category image. This builder
keeps the product mass in front and demotes the person to supporting presence.

Usage:
  python alaya/production/prompt_builder.py ALY00104
  python alaya/production/prompt_builder.py --all-thumbs
"""
from __future__ import annotations

import argparse
import csv
import sys

CSV = "/tmp/arena-coding-uploads/alaya_category_image_prompts_v2_GOOGLE_FLOW_READY.csv"

ACCENT = "#D9A3A0"  # blush rose, Beauty & Personal Care
IVORY = "#F7F3EC"
INK = "#1F2A2E"

PALETTE = (
    f"Palette strictly warm ivory {IVORY}, deep ink {INK} and one accent {ACCENT} "
    "(blush rose) with pearl white. No other colour."
)

NO_TEXT = (
    "No text, no letters, no numbers, no logos, no brand marks, no labels, no printed "
    "packaging copy, no price tags, no badges, no watermark, no UI, no frame, no border."
)

PHOTO = (
    "Photographed, not rendered: soft diffused daylight key from the upper left with gentle "
    "fill, believable contact shadows, natural lens vignette, mild film grain, restrained "
    "professional grading, natural whites and skin, slightly off-centre asymmetric framing, "
    "small lived-in detail. No CGI, no 3D render, no plastic surfaces, no hyper-symmetry, "
    "no airbrushed skin, no stock-photo pose, no fake bokeh."
)

SOCK_W = "She wears plain socks on both feet, outside the frame."
SOCK_M = "No socks are added to him."


def load(path: str = CSV) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))
    for r in rows:
        r["_prio"] = r.get("priority", "P1")
    return rows


def get(rows: list[dict], node_id: str, asset_type: str) -> dict:
    hits = [
        r
        for r in rows
        if r["node_id"] == node_id
        and r["asset_type"] == asset_type
        and r["priority"] == "P1"
    ]
    if len(hits) != 1:
        raise SystemExit(f"{node_id}/{asset_type}: expected 1 P1 row, got {len(hits)}")
    return hits[0]


def subjects(row: dict, n: int) -> list[str]:
    items = [s.strip() for s in row["subject_examples"].split(";") if s.strip()]
    # keep the hero first, take n of them
    return items[:n]


def listing(items: list[str]) -> str:
    if len(items) == 1:
        return items[0]
    return ", ".join(items[:-1]) + " and " + items[-1]


def thumb(row: dict) -> str:
    cat = row["full_path"].split(">")[-1].strip()
    parent = row["full_path"].split(">")[0].strip()
    hmode = row["human_mode"]
    n = 3 if len(subjects(row, 4)) >= 3 else len(subjects(row, 4))
    prods = subjects(row, n)
    if hmode == "person":
        women_heavy = cat in {
            "Cleansers & Makeup Removal",
            "Serums & Targeted Treatments",
            "Moisturisers & Skin Comfort",
            "Sun Care & SPF",
            "Masks, Exfoliants & Skincare Tools",
            "Complexion & Base Makeup",
            "Eye & Brow Makeup",
            "Lip Colour & Lip Care",
            "Nail Colour & Manicure",
            "Shampoo & Conditioner",
            "Scalp & Hair Treatments",
            "Styling & Finishing",
            "Hair Styling Tools",
        }
        who = "woman" if women_heavy else "person"
        sock = SOCK_W if who == "woman" else ""
        human = (
            f"A fictional adult South Asian {who} supports the products without competing with "
            "them: her hand and forearm enter from the right edge, cropped at the wrist, holding "
            "the hero product up to the light and turning it so its shape reads — five correct "
            "fingers, natural grip, real skin texture with visible pores. Only a soft, "
            "out-of-focus sliver of her shoulder and jaw sits at the extreme left edge, well "
            "outside the product safe area, face turned away. The products stay the largest, "
            "sharpest thing in frame. " + (sock + " " if sock else "")
        )
    elif hmode == "partial":
        human = (
            "Hands only, cropped at the forearm, supporting the products without competing with "
            "them: one hand rests on or lifts the hero product, five correct fingers, natural "
            "grip, real skin texture. No face, no other body parts. The products stay the "
            "largest, sharpest thing in frame. "
        )
    else:
        human = "No people, no hands, no body parts. "
    return (
        f"Square category thumbnail, 1:1, 800 x 800, for '{cat}' in {parent}. "
        "Tight, clean commercial product still life, not a lifestyle portrait. "
        f"SUBJECT: a tight cluster of {len(prods)} unbranded products — {listing(prods)} — "
        "filling about 70 percent of the frame, centred, with an even 15 percent safe margin on "
        "all four sides, every item fully inside the safe area and separately readable at "
        "120 x 120 pixels and after a circular crop. The hero product stands tallest and "
        "slightly in front, the others stepped behind it, grouped so they touch at most by "
        "contact shadow, never overlapping each other's silhouette. "
        "Product construction: realistic proportions, correct caps and pumps, matte or frosted "
        "surfaces, glass, ceramic and soft-touch plastic with physically accurate reflections. "
        f"{human}"
        "SET: a clean seamless studio sweep tinted with the department accent — blush rose "
        f"{ACCENT} warming to pearl white, smooth and unbroken, softly graduated, with soft "
        "grounded contact shadows under each product. "
        "LIGHT: large soft source from the upper left, gentle fill from the right, no harsh "
        "speculars, no coloured gels. "
        f"CAMERA: 85mm at f/5.6, product plane entirely sharp, only the far edge of the sweep "
        f"falling off. {PALETTE} {PHOTO} {NO_TEXT} "
        "One photograph, one framing, no collage, no grid, no multi-panel."
    )


def card(row: dict) -> str:
    cat = row["full_path"].split(">")[-1].strip()
    parent = row["full_path"].split(">")[0].strip()
    prods = subjects(row, 4)
    hero, support = prods[0], prods[1:]
    if cat in {"Daily Grooming & Oral Care", "Fragrance"}:
        who, sock = "man", SOCK_M
    else:
        who, sock = "woman", SOCK_W
    return (
        f"Category card image, 4:3 landscape, 1200 x 900, for '{cat}' in {parent}. "
        "Premium commercial still life with one supporting person, product-led, not a portrait. "
        f"SUBJECT: one hero {hero} standing large in the near foreground just right of centre, "
        "about 45 percent of the frame height, razor sharp — cap, neck and body all readable; "
        f"with {listing(support)} arranged around it as supporting products, all unbranded, "
        "each physically separate and complete, no fused or duplicated items. "
        f"SET: pale marble vanity with faint grey veining and a pearl-white plaster wall, a "
        "pale window off-frame to the upper left, one folded ivory towel, a few water droplets, "
        "nothing else. "
        f"PERSON, supporting only: a fictional adult South Asian {who}, softly out of focus "
        "behind and slightly left of the products, mid-routine and turned away from the lens — "
        "her hand comes forward into the product plane to rest on the hero product, in sharp "
        "focus with five correct fingers and real skin texture, while her face and shoulder "
        "stay one stop softer. Natural unretouched skin, visible pores, flyaway hair, ivory "
        "cotton with real creases, no eye contact, no pose. The products must remain the "
        "largest and sharpest element in the frame. " + sock + " "
        "COMPOSITION: products in the right two thirds inside a 10 percent safe margin; the "
        "bottom-left third is calm, uncluttered marble with a gentle shadow falloff so a "
        "caption can sit there. "
        f"LIGHT: soft diffused window daylight from the upper left with gentle fill and "
        f"believable contact shadows. CAMERA: 50mm at f/4, natural perspective, straight "
        f"verticals. {PALETTE} {PHOTO} {NO_TEXT} "
        "One photograph, one framing, no collage, no grid, no multi-panel."
    )


BUILDERS = {"subcategory_thumb": thumb, "category_card": card}

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("node_id", nargs="?")
    ap.add_argument("--asset-type", default="subcategory_thumb")
    ap.add_argument("--all-thumbs", action="store_true")
    a = ap.parse_args()
    rows = load()
    if a.all_thumbs:
        beauty = [
            r
            for r in rows
            if r["department_name"] == "Beauty & Personal Care"
            and r["asset_type"] == "subcategory_thumb"
            and r["priority"] == "P1"
        ]
        for r in beauty:
            print(f"\n{'='*90}\n{r['node_id']}  {r['human_mode']}  {r['full_path']}\n")
            print(thumb(r))
    else:
        if not a.node_id:
            sys.exit("need node_id or --all-thumbs")
        print(BUILDERS[a.asset_type](get(rows, a.node_id, a.asset_type)))
