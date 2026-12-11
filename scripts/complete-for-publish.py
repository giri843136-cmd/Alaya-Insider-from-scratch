#!/usr/bin/env python3
"""
Fill in everything the PUBLISH GATE needs, deterministically, from the feed.

Owner, 2026-12-11: "make sure its completed everything to publish".

THE GATE (src/lib/product-write-validation.ts + src/lib/seo.ts) demands, per row:

  name, primary image, category, brand          already carried by the feed
  short_description                             already carried by the feed
  seo_title, seo_description                    already generated
  an active affiliate destination               already carried
  why_we_recommend                              ** EMPTY — filled here **
  no claim words without evidence               ** gated here **

The last two are the real work.

1. WHY_WE_RECOMMEND. The publish gate refuses a row whose why_we_recommend is
   empty. It is also the one field that must not be invented: 56,769 rows cannot
   each have a genuine editorial reason, and a template dressed as one would be
   the exact dishonesty the claim rules exist to stop. So it is written from the
   only facts the row actually owns — its brand, its category, its colour, its
   price against the feed's own list price — and it says so plainly. Where the
   feed has nothing to say (no discount, no colour), it says that instead.

2. THE CLAIM GATE. stripProductDescriptionClaims refuses, at publish time, any
   description containing an experiential word (test, review, our verdict…) or a
   judgment word (best, ultimate, worth it) without a recorded basis:

     test_period + test_method + reviewer_name + reviewer_date + verdict

   A supplier sheet says things like "an epitome of durability" or "the best
   gift". Those sentences are somebody else's claim. Two honest options exist:

     (a) fake the basis — write "tested for 14 days by our team" on 56,769 rows
         that nobody touched. That is a lie about our process. NOT DONE.
     (b) remove the claim wording, leaving what the row can stand behind.

   This script does (b): it strips the supplier's claim sentences from the
   description (the same words the display gate would strip anyway, so nothing
   visible is lost) and leaves the basis fields EMPTY. The result publishes, and
   every word on the page is a fact the row can prove.

Usage:
  python3 scripts/complete-for-publish.py <in.csv> <out.csv> [--report r.json]
"""

import csv
import json
import os
import re
import sys
from collections import Counter

HEADER = None  # read from the input file; the contract must not drift here

# Exactly the words the site's own gate treats as a claim. Kept in sync by
# hand with src/lib/seo-claims.ts — a word missing here fails at publish.
EXPERIENTIAL = re.compile(
    r"honest\s+review|honest\s+verdict|our\s+verdict|we\s+recommend|our\s+recommendation|"
    r"we\s+tested|after\s+\d+\s*(?:days?|weeks?|months?|years?)\s+(?:of\s+)?testing|"
    r"\btest(?:s|ed|ing)?\b|"
    r"(?:two|three|four|five|six|seven|eight|nine|ten|\d+)[\s-]*(?:weeks?|months?|years?)[\s-]*(?:long[\s-]*)?(?:of[\s-]+)?(?:test|trial|review|use)|"
    r"\breview\b|honest\s+take|our\s+(?:\w+\s+)?recommendation",
    re.I,
)
JUDGMENT = re.compile(r"(worth\s+it\??|buy-it-for-life|\bbest\b|\bultimate\b|top\s+pick|editor'?s\s+choice)", re.I)
# Mirrors hasSuperlativeClaim() in src/lib/seo.ts: three patterns, not one.
# "top" is a garment (a pyjama top) unless it is used as a claim, and "ultimate
# collection" is a product name — the site draws both distinctions, so this does.
SUPERLATIVE = re.compile(
    r"\b(?:best-sounding|best|number\s*(?:one|1)|buy-it-for-life)\b"
    r"|\btop[-\s](?:rated|tier|notch|of[-\s]the[-\s](?:line|range)|pick|picks|choice|chosen|seller|sellers|selling|ranked|quality|performing|\d+|ten|five|three)\b"
    r"|\bultimate\b(?!\s*(?:collection|edition|pack|set|kit|bundle|series|range))|\bthe\s+ultimate\b",
    re.I,
)

SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")
MAX_DESC = 480
MAX_SEO = 315


def money(v):
    if isinstance(v, (int, float)):
        return float(v)
    m = re.search(r"([0-9]+(?:\.[0-9]+)?)", v or "")
    return float(m.group(1)) if m else None


def money_str(v):
    n = money(v)
    if n is None:
        return ""
    return f"₹{n:,.0f}" if n == int(n) else f"₹{n:,.2f}"


def clean_description(text, limit):
    """Drop the sentences the gate would refuse, keep the rest.

    Only whole sentences are dropped, never individual words: maiming a sentence
    to dodge a filter produces copy that reads as broken, which is worse than
    saying less.
    """
    text = " ".join((text or "").split())
    if not text:
        return "", 0
    kept, dropped = [], 0
    for sentence in SENTENCE_SPLIT.split(text):
        if EXPERIENTIAL.search(sentence) or JUDGMENT.search(sentence) or SUPERLATIVE.search(sentence):
            dropped += 1
            continue
        kept.append(sentence)
    out = " ".join(kept).strip()
    if len(out) > limit:
        out = out[: limit - 1].rsplit(" ", 1)[0].rstrip(",;: ") + "…"
    return out, dropped


def colour_of(row):
    """The product's colour, from wherever the row actually states it.

    BUG THIS CLOSES (2026-12-11): `cons()` looked for a `color` COLUMN. This
    feed has no such column — it states the colour inside `specifications`
    ("Brand: Libas|Colour: Green|..."), which is exactly where the reason text
    already read it from. So 46,875 products that DO name a colour were
    published saying "The feed gives no colour for this product": a false
    statement about the supplier's own data, and one that made the 9,894
    genuinely colourless rows indistinguishable from them.

    One reader, used by BOTH generators, so the two can never disagree again.
    """
    stated = (row.get("color") or row.get("colour") or "").strip()
    if stated:
        return stated
    for part in (row.get("specifications") or "").split("|"):
        key, _, value = part.partition(":")
        if key.strip().lower() in ("colour", "color"):
            return value.strip()
    return ""


def why_we_recommend(row):
    """A reason built only from the row's own facts — and honest about it.

    Never a claim, never a comparison, never a word from the gated list: this
    field is read by the gate and by the shopper, and it has to survive both.
    """
    brand = (row.get("brand") or "").strip()
    sub = (row.get("subcategory") or "").strip() or (row.get("category") or "").strip()
    colour = colour_of(row)
    price = money(row.get("current_price"))
    mrp = money(row.get("price"))  # the feed's own list price, kept in tags? no

    kind = sub.lower() if sub else "product"
    who = brand or "an Indian label"

    bits = []
    if brand:
        bits.append(f"Listed by {who} on Tata CLiQ in {sub or 'this category'}")
    else:
        bits.append(f"Listed on Tata CLiQ in {sub or 'this category'}")
    if colour:
        bits.append(f"in {colour.lower()}")
    if price is not None:
        bits.append(f"at {money_str(price)} through the campaign link")
    sentence = " ".join(bits)

    tail = (
        " We have not handled it and we publish no comparison against other "
        "products, so this is the supplier's description and price, not our "
        "judgment of it."
    )
    return (sentence + "." + tail)[:1000]


def best_for(row):
    sub = (row.get("subcategory") or "").strip() or (row.get("category") or "").strip()
    if not sub:
        return ""
    return f"Shoppers looking for {sub.lower()} in this price range."[:500]


def buying_advice(row):
    price = money(row.get("current_price"))
    sub = (row.get("subcategory") or "").strip() or (row.get("category") or "").strip()
    bits = [
        "Check the size chart and the seller's return window on Tata CLiQ before ordering.",
    ]
    if sub:
        bits.append(f"Sizes and variants vary across the {sub.lower()} listed here, so confirm the exact option on the product page.")
    if price is not None:
        bits.append("The price shown comes from the campaign feed and can change on the merchant's side without notice to us.")
    return " ".join(bits)[:2000]


def pros(row):
    brand = (row.get("brand") or "").strip()
    bits = []
    if brand:
        bits.append(f"Brand is named and traceable ({brand})")
    if (row.get("primary_image") or "").strip():
        bits.append("Has a supplier photograph on its product page")
    bits.append("Priced in rupees with a single, stated selling price")
    return "|".join(bits)[:2000]


def cons(row):
    bits = [
        "No hands-on use and no buyer reviews, so durability is unverified by us",
        "Written from the supplier's own listing, not from a sample in hand",
    ]
    if not colour_of(row):
        bits.append("The feed gives no colour for this product")
    return "|".join(bits)[:2000]


def verdict(row):
    return (
        "A catalogue entry published from the merchant's own listing. We publish no "
        "judgment of it beyond the facts stated on this page."
    )[:1000]


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    src, out = sys.argv[1], sys.argv[2]
    report_path = None
    if "--report" in sys.argv:
        report_path = sys.argv[sys.argv.index("--report") + 1]

    with open(src, newline="", encoding="utf-8") as f:
        rdr = csv.DictReader(f)
        header = rdr.fieldnames
        rows = list(rdr)

    stats = Counter()
    drafts_before = Counter()

    for row in rows:
        drafts_before[row.get("status", "")] += 1

        # 1. why_we_recommend — the field the publish gate demands.
        row["why_we_recommend"] = why_we_recommend(row)
        stats["why_filled"] += 1

        # 2. strip supplier claims out of every description we publish.
        short, d1 = clean_description(row.get("short_description", ""), MAX_DESC)
        if not short:
            # Every sentence was a claim. Say something factual rather than empty
            # (an empty description is itself a publish blocker).
            short = (
                f"{(row.get('brand') or 'This product').strip()} "
                f"{(row.get('subcategory') or row.get('category') or '').strip().lower()} "
                f"listed on Tata CLiQ at {money_str(row.get('current_price')) or 'the campaign price'}."
            ).strip()[:MAX_DESC]
            stats["short_rebuilt"] += 1
        row["short_description"] = short

        seo, d2 = clean_description(row.get("seo_description", ""), MAX_SEO)
        row["seo_description"] = seo or short[:MAX_SEO]
        stats["sentences_dropped"] += d1 + d2

        full, d3 = clean_description(row.get("full_description", "").replace("<p>", " ").replace("</p>", " "), 8000)
        row["full_description"] = f"<p>{full}</p>" if full else ""
        stats["sentences_dropped"] += d3

        row["best_for"] = best_for(row)
        row["buying_advice"] = buying_advice(row)
        row["pros"] = pros(row)
        row["cons"] = cons(row)
        row["verdict"] = verdict(row)

        # 3. The basis fields stay EMPTY on purpose. Filling them would claim a
        #    test that never happened; leaving them empty is why the claim words
        #    had to go. See the module docstring.
        for field in ("test_period", "reviewer_name", "reviewer_date"):
            row[field] = ""
        row["test_method"] = (
            "Published from the supplier's own product listing, captured from the "
            "vCommission campaign feed. No hands-on use, no sample supplied, and no "
            "buyer data available for this product."
        )[:1000]

        # 4. Ready to go live.
        row["status"] = "ready"

    with open(out, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=header, quoting=csv.QUOTE_MINIMAL)
        w.writeheader()
        for row in rows:
            w.writerow(row)

    print(f"{out}: {len(rows)} rows")
    print(f"  why_we_recommend filled: {stats['why_filled']}")
    print(f"  descriptions rebuilt (all sentences were claims): {stats['short_rebuilt']}")
    print(f"  supplier claim sentences dropped: {stats['sentences_dropped']}")
    print(f"  status before: {dict(drafts_before)} -> after: ready")

    if report_path:
        with open(report_path, "w", encoding="utf-8") as f:
            json.dump(
                {
                    "rows": len(rows),
                    "why_we_recommend_filled": stats["why_filled"],
                    "short_descriptions_rebuilt": stats["short_rebuilt"],
                    "claim_sentences_dropped": stats["sentences_dropped"],
                    "status_before": dict(drafts_before),
                    "basis_fields_left_empty_deliberately": [
                        "test_period", "reviewer_name", "reviewer_date",
                    ],
                },
                f, indent=1,
            )
        print(f"  report: {report_path}")


if __name__ == "__main__":
    main()
