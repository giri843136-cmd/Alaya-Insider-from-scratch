#!/usr/bin/env python3
"""Build row-accurate prompts from alaya_category_image_prompts_v2_GOOGLE_FLOW_READY.csv.

The CSV row is the source of truth. Composition, palette and setting come from the
master prompt's department style cards; nothing is invented per image.

What the first four Beauty passes taught (2026-11-18), encoded here:

1. The product holds the frame mass. Thumb: 1-4 products at ~70% of the frame with a
   15% margin, on a clean seamless sweep tinted with the accent, legible at 120px.
   Card: hero at roughly half the frame height, centred slightly right, 10% margin,
   calm bottom-left. Banner: products right 55%, left 40% clear.
2. A posed figure *beside* the products reads as a blog photo, not a category tile.
   But a hand in *every* tile reads as a template (owner, 2026-11-18), so presence is
   planned per asset: `hand` = one cropped hand, `none` = products only, `person` = a
   partial figure caught in a real use moment. Cards hold a person in the moment;
   thumbs are product-led, roughly half with a hand. See PRESENCE_PLAN below.
3. What makes a product desirable is product theatre: a cream swirl, foundation
   swatches, lather, condensation, refracted liquid, a wet reflection, a used crease.
4. Modesty gate on any figure that does appear: fully dressed, long sleeves, collar.
5. Socks are visible where a woman's feet are in frame; men never get socks. The CSV's
   own note is stronger: men in a Health & Wellness card read as stock. Cast women.
6. The master brief's sensitive list is product-only, no body parts: health monitors,
   first aid, sexual wellness, feminine care.

Usage:
  python prompt_builder.py ALY00139                 # thumb prompt
  python prompt_builder.py ALY00138 --kind card
  python prompt_builder.py --department "Health & Wellness" --kind thumb --limit 3
"""
from __future__ import annotations

import argparse
import csv
import sys

CSV = "/tmp/arena-coding-uploads/alaya_category_image_prompts_v2_GOOGLE_FLOW_READY.csv"

IVORY = "#F7F3EC"
INK = "#1F2A2E"

# Department style cards (master prompt section 6).
DEPARTMENTS: dict[str, dict[str, str]] = {
    "Electronics & Computing": dict(
        accent="#2F4B66", surface="a matte pale-oak desk", wall="cool mist-grey plaster",
        mood="calm modern tech corner", people="none",
    ),
    "Appliances & Climate": dict(
        accent="#5E8C8A", surface="a pale stone kitchen counter", wall="airy white plaster",
        mood="bright minimal utility corner", people="optional-hands",
    ),
    "Fashion & Apparel": dict(
        accent="#B5694A", surface="natural linen", wall="warm sand plaster",
        mood="editorial flat-lay", people="per-row",
    ),
    "Beauty & Personal Care": dict(
        accent="#D9A3A0", surface="wet pale marble", wall="pearl-white plaster",
        mood="bright bathroom vanity", people="hands",
    ),
    "Health & Wellness": dict(
        accent="#7FA58B", surface="pale light-oak and warm oat linen", wall="soft oat plaster",
        mood="quiet daylight wellness corner", people="hands",
    ),
    "Home, Furniture & Kitchen": dict(
        accent="#A98467", surface="warm walnut and cream ceramic", wall="oat plaster",
        mood="sunlit lived-in home vignette", people="hands",
    ),
    "Toys & Games": dict(
        accent="#F2B84B", surface="a pale pastel play-mat", wall="soft cream plaster",
        mood="bright tidy playroom floor", people="per-row",
    ),
    "Sports & Outdoors": dict(
        accent="#2E6F57", surface="light-wood floor and charcoal rubber", wall="pale grey plaster",
        mood="clean training space, morning sun", people="hands",
    ),
    "Automotive & Mobility": dict(
        accent="#3B4045", surface="polished concrete", wall="graphite-grey wall",
        mood="tidy modern garage", people="hands",
    ),
    "Arts, Crafts & Sewing": dict(
        accent="#D9A441", surface="kraft paper on a studio table", wall="paper white",
        mood="artist's studio tabletop, top-down", people="hands",
    ),
    "Tools, Home Improvement & Industrial": dict(
        accent="#E0B01E", surface="clean timber workbench", wall="pegboard and pale plaster",
        mood="organised workshop bench", people="hands",
    ),
    "Garden, Patio & Outdoor Living": dict(
        accent="#5B8C4F", surface="weathered teak table", wall="warm stone wall",
        mood="garden terrace in late-day light", people="hands",
    ),
    "Luggage & Travel": dict(
        accent="#23395B", surface="tan leather and a light lounge table", wall="soft warm grey",
        mood="travel flat-lay / lounge", people="hands",
    ),
    "Collectibles, Art & Handmade": dict(
        accent="#5B3A5A", surface="gallery plinths and off-white", wall="plaster gallery wall",
        mood="restrained gallery display", people="hands",
    ),
    "Party, Seasonal & Gifts": dict(
        accent="#B83B6B", surface="cream table linen", wall="warm cream",
        mood="tasteful celebration table", people="per-row",
    ),
}

NO_TEXT = (
    "No text, no letters, no numbers, no logos, no brand marks, no labels, no printed "
    "packaging copy, no badges, no watermark, no UI, no frame, no border, no collage, "
    "no grid, no multi-panel."
)
PHOTO = (
    "Photographic, not rendered: available light, natural lens vignette, mild film grain, "
    "restrained professional grading, believable contact shadows and reflections, small "
    "lived-in detail, slightly off-centre asymmetric framing. No CGI sheen, no plastic "
    "look, no hyper-symmetry, no airbrushed skin, no stock-photo pose, no fake bokeh, no "
    "floating objects."
)
HAND_BODY = (
    " five correct fingers, a believable grip, real skin texture and pores, plain "
    "unpolished nails. No face, no torso, no seated figure anywhere in the frame."
)
# The hand is not the same hand in every tile: direction alternates so the department
# does not read as a template (owner note, 2026-11-18).
HANDS = {
    "right": "ONE HAND only, entering from the right edge and cropped at the forearm,",
    "left": "ONE HAND only, entering from the left edge and cropped at the forearm,",
    "top": "ONE HAND only, reaching down from the top edge and cropped above the wrist,",
    "behind": "ONE HAND only, seen from behind the products and cropped at the wrist, the "
              "forearm out of focus,",
}
HAND_ORDER = ("right", "top", "left", "behind")
HAND = HANDS["right"] + " engaging the product naturally —" + HAND_BODY
NOBODY = "No people, no hands, no body parts, no reflections of people."
# Standing rule: a woman's or girl's foot is never bare — plain ribbed crew socks, in
# frame and clear of the crop. Men's feet are always bare and are never given socks.
SOCKS = (
    "If a foot is anywhere in the frame it belongs to a woman and wears a plain ribbed "
    "cream crew sock, fully in frame, not cropped, not sliding off; a man's feet are "
    "always bare and are never given socks."
)
# Human presence is a per-asset decision, not a template. `hand` = one cropped hand,
# `none` = products only, `person` = a partial figure caught in the use moment.
PRESENCE_PLAN = {
    # Product-only tiles. Owner note (2026-11-18): a hand in every single tile reads as a
    # template, so roughly half the department is shot products-only. The master brief
    # makes the sensitive rows product-only outright: "Health monitors, first aid, sexual
    # wellness, feminine care: neutral, tasteful, product-only, no body parts."
    "ALY00139": "none",   # vitamins - re-shot product-only after the oversized-hand fault
    "ALY00147": "none",   # recovery tools - same fault
    "ALY00151": "none",   # blood pressure & pulse monitors - health monitor, sensitive
    "ALY00152": "none",   # thermometers & test devices - health monitor, sensitive
    "ALY00155": "none",   # first aid kits & wound care - sensitive
    "ALY00159": "none",   # feminine & menstrual care - sensitive (CSV row is `none`)
    "ALY00160": "none",   # sexual wellness - sensitive (CSV row is `none`)
    "ALY00164": "none",   # hearing protection - products carry the tile on their own
    # A human in the use moment, the one tile in the department where feet belong.
    "ALY00149": "person",  # hot & cold comfort - a socked pair of feet beside the pad
    # Everything else keeps one cropped hand: 00140, 00141, 00143, 00144, 00148,
    # 00156, 00157, 00161, 00163. Mix across the department: 10 product-only,
    # 9 hand, 1 person.
}

def hand_for(node_id: str) -> str:
    variant = HAND_ORDER[sum(map(ord, node_id)) % len(HAND_ORDER)]
    return HANDS[variant] + " engaging the product naturally —" + HAND_BODY


def load(path: str = CSV) -> list[dict]:
    with open(path, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def get(rows, node_id: str, kind: str) -> dict:
    at = {"card": "category_card", "thumb": "subcategory_thumb",
          "banner": "department_banner", "slim": "category_banner"}[kind]
    hits = [r for r in rows if r["node_id"] == node_id and r["asset_type"] == at
            and r["priority"] == "P1"]
    if len(hits) != 1:
        raise SystemExit(f"{node_id}/{at}: expected exactly one P1 row, got {len(hits)}")
    return hits[0]


def items(row: dict, n: int) -> list[str]:
    return [s.strip() for s in row["subject_examples"].split(";") if s.strip()][:n]


def listing(xs: list[str]) -> str:
    return xs[0] if len(xs) == 1 else ", ".join(xs[:-1]) + " and " + xs[-1]


def style(row: dict) -> dict[str, str]:
    dep = row["department_name"]
    if dep not in DEPARTMENTS:
        sys.exit(f"no style card for {dep!r}")
    return DEPARTMENTS[dep]


PRESENCE_OVERRIDE = ""


# Some categories cannot sit on a studio sweep: a sofa floating on a colour gradient
# reads as a catalogue cut-out. These thumbs are shot as a styled corner of a real room
# instead - plaster wall, oak floor, one honest light. Everything else stays on the sweep.
ROOM_THUMBS = {
    "ALY00170",  # rugs & soft flooring
    "ALY00172", "ALY00173", "ALY00174", "ALY00175", "ALY00176",  # furniture by room
    "ALY00178", "ALY00179", "ALY00180",  # bed linen, pillows, mattress comfort
    "ALY00188",  # bath linen
    "ALY00194",  # entryway bench
    "ALY00200", "ALY00201", "ALY00202",  # lighting and fans
}


def people_line(row: dict, surface: str) -> str:
    node = row["node_id"]
    mode = PRESENCE_OVERRIDE or PRESENCE_PLAN.get(node, row["human_mode"])
    if mode == "none":
        return NOBODY + " "
    if mode == "person":
        return (
            "ONE PERSON only, caught in a real use moment and cropped by the frame - no "
            "face needed, no posed model, no seated figure beside the products. "
            + SOCKS + " "
        )
    # `hand`, and CSV `partial`: the row can carry a hand, but not every tile needs one.
    return hand_for(node) + " "


def room_thumb(row: dict) -> str:
    st = style(row)
    cat = row["full_path"].split(">")[-1].strip()
    prods = items(row, 3)
    return (
        f"Category thumbnail, 1:1, 800x800, for '{cat}' in {row['department_name']}. "
        f"A styled corner of a real, sunlit room showing {len(prods)} unbranded pieces — "
        f"{listing(prods)} — grouped together and filling about 70 percent of the frame, "
        "centred, with an even 15 percent safe margin, each piece whole and separately "
        "readable at 120x120 pixels and after a circular crop. Correct scale and correct "
        "joinery: visible leg taper, an apron rail, a real cushion seam, a shadow gap under "
        "the frame, no miniature props and no floating. "
        f"SET: an oat-plaster wall tinted toward the accent {st['accent']}, a pale oak "
        "floor, one folded textured cloth and at most one small object, in a "
        f"{st['mood']}. {people_line(row, st['surface'])}"
        "LIGHT: one large window from the upper left, a visible soft gradient across the "
        "wall and floor, a warm rim on the edges, long gentle shadows to the lower right, "
        "no harsh speculars, the light source itself never visible. "
        f"CAMERA: 35mm at f/4, natural perspective, straight verticals. Palette {IVORY}, "
        f"{INK} and the single accent {st['accent']}. "
        "PRODUCT THEATRE: one honest sign of use — a real crease, a slumped cushion, a "
        "book left open, wear on a floor. Never clutter. "
        f"{PHOTO} {NO_TEXT} One photograph."
    )


def thumb(row: dict) -> str:
    st = style(row)
    cat = row["full_path"].split(">")[-1].strip()
    prods = items(row, 3 if len(items(row, 4)) >= 3 else 2)
    return (
        f"Category thumbnail, 1:1, 800x800, for '{cat}' in {row['department_name']}. "
        f"A tight, beautifully lit product still life of {len(prods)} unbranded products — "
        f"{listing(prods)} — filling about 70 percent of the frame, centred, with an even "
        "15 percent safe margin, every item whole inside the safe area and separately "
        "readable at 120x120 pixels and after a circular crop. "
        "The hero stands tallest and slightly forward, the others stepped behind; each is "
        "physically separate and complete, correct construction, real materials with "
        "accurate thickness, weight and reflection. "
        f"SET: a clean seamless studio sweep tinted with the department accent "
        f"{st['accent']}, warming to warm ivory {IVORY}, smooth and unbroken, with soft "
        f"grounded contact shadows. {people_line(row, st['surface'])}"
        f"LIGHT: one large soft source from the upper left with gentle fill from the right, "
        "a warm rim on the edges and a soft shadow to the lower right, no harsh speculars. "
        f"CAMERA: 85mm at f/5.6, the product plane entirely sharp, only the far edge of the "
        f"sweep falling off. Palette {IVORY}, {INK} and the single accent {st['accent']}. "
        "PRODUCT THEATRE: one honest sign of use — a drip, a texture, a fine dusting — "
        "never clutter. "
        f"{PHOTO} {NO_TEXT} One photograph."
    )


def card(row: dict) -> str:
    st = style(row)
    cat = row["full_path"].split(">")[-1].strip()
    prods = items(row, 4)
    hero, support = prods[0], prods[1:]
    return (
        f"Category card, 4:3 landscape, 1200x900, for '{cat}' in {row['department_name']}. "
        "One beautiful close product still life that makes the products look desirable — "
        "the tile a top retailer would use. "
        f"PRODUCTS LARGE, filling most of the frame: a {hero} as hero at roughly half the "
        f"frame height, centred slightly right, razor sharp, with {listing(support)} "
        "arranged around it as supporting products — all unbranded, physically separate and "
        "complete, real materials, accurate reflections, honest contact shadows. "
        f"SET: {st['surface']} with {st['wall']} behind, in a {st['mood']}, one folded "
        "textured cloth and nothing unrelated. "
        "PRODUCT THEATRE: one convincing sign of use appropriate to the product — a "
        "texture, a swatch, a drip, a used crease — that rewards looking closely. "
        f"{people_line(row, st['surface'])}"
        "COMPOSITION: products inside a 10 percent safe margin, the bottom-left third calm "
        "for a caption. "
        "LIGHT: real window light from the upper left, a visible soft gradient across the "
        "wall, a warm rim on the edges and a long soft shadow to the lower right. "
        f"CAMERA: 85mm at f/4, natural perspective, straight verticals. Palette {IVORY}, "
        f"{INK} and the single accent {st['accent']}. "
        f"{PHOTO} {NO_TEXT} One photograph."
    )


def banner(row: dict) -> str:
    st = style(row)
    prods = items(row, 5)
    return (
        "Department banner, 3:1, 2400x800, for the "
        f"'{row['department_name']}' department page. One cohesive, beautifully lit still "
        f"life of unbranded products — {listing(prods)} — in the RIGHT 55 percent of the "
        "frame, layered in depth with one hero object larger in front and the others "
        "stepped behind, all sharp and complete. The LEFT 40 percent stays calm and "
        "low-detail for a headline and button, and nothing important sits near the edges. "
        f"SET: {st['surface']} with {st['wall']}, a {st['mood']}, one folded cloth. "
        "LIGHT: real window light from the upper left, a soft gradient across the wall, "
        "warm rim on the objects, long gentle shadows. "
        f"CAMERA: 50mm at f/5.6, natural perspective, straight verticals. Palette {IVORY}, "
        f"{INK} and the single accent {st['accent']}. Clearly a different department mood "
        "from Beauty, same photographic discipline. "
        f"{PHOTO} {NO_TEXT} One photograph."
    )


BUILDERS = {"thumb": thumb, "card": card, "banner": banner}


def run_thumb(row: dict) -> str:
    return room_thumb(row) if row["node_id"] in ROOM_THUMBS else thumb(row)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("node_id", nargs="?")
    ap.add_argument("--kind", default="thumb", choices=sorted(BUILDERS))
    ap.add_argument("--department")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--presence", default="", choices=["", "none", "hand", "person"],
                    help="override the per-asset human presence plan")
    a = ap.parse_args()
    PRESENCE_OVERRIDE = globals()["PRESENCE_OVERRIDE"] = a.presence
    rows = load()
    if a.department:
        at = {"thumb": "subcategory_thumb", "card": "category_card",
              "banner": "department_banner"}[a.kind]
        sel = [r for r in rows if r["department_name"] == a.department
               and r["asset_type"] == at and r["priority"] == "P1"]
        if a.limit:
            sel = sel[: a.limit]
        for r in sel:
            pres = PRESENCE_OVERRIDE or PRESENCE_PLAN.get(r["node_id"], r["human_mode"])
            print(f"\n{'='*88}\n{r['node_id']}  {r['human_mode']} -> {pres}  {r['full_path']}\n")
            print(run_thumb(r) if a.kind == "thumb" else BUILDERS[a.kind](r))
    else:
        if not a.node_id:
            sys.exit("need a node_id, or --department")
        print(run_thumb(get(rows, a.node_id, a.kind)) if a.kind == "thumb" else BUILDERS[a.kind](get(rows, a.node_id, a.kind)))
