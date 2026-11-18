"""Ingest real photographs as site-ready Beauty assets.

Takes photographer/stock originals whose filenames match the CSV filename stem
(for example `aly00103-skincare-category-card.jpg`) and produces the exact WebP
the site expects, at the dimensions and byte budget in the production CSV.

    python alaya/production/ingest_photo.py --source public/images/source/beauty \
        --out public/images/categories/beauty [--dry-run]

Design notes:
- Crops are centre-weighted with a mild upward bias, which is right for product
  shots where the subject sits slightly above centre.
- Nothing is sharpened or filtered. Real photographs are left alone apart from
  the crop and the WebP encode.
- Existing files are overwritten only when --force is passed.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from pathlib import Path

import sys

sys.path.insert(0, "/tmp/beauty-py")

from PIL import Image, ImageOps

CSV = Path("/tmp/arena-coding-uploads/alaya_category_image_prompts_v2_GOOGLE_FLOW_READY.csv")
DEPARTMENT = "Beauty & Personal Care"
# Byte ceilings per asset class; well inside what the site already ships.
BUDGET = {"department_banner": 180_000, "category_card": 120_000, "subcategory_thumb": 60_000}


def load_rows() -> dict[str, dict]:
    with CSV.open(encoding="utf-8-sig", newline="") as handle:
        return {
            row["filename"]: row
            for row in csv.DictReader(handle)
            if row["department_name"] == DEPARTMENT
        }


def safe_crop(img: Image.Image, width: int, height: int) -> Image.Image:
    target = width / height
    src = img.width / img.height
    if src > target:  # too wide: trim sides
        new_w = int(round(img.height * target))
        left = (img.width - new_w) // 2
        box = (left, 0, left + new_w, img.height)
    else:  # too tall: trim from the bottom more than the top
        new_h = int(round(img.width / target))
        top = int(round((img.height - new_h) * 0.42))
        box = (0, top, img.width, top + new_h)
    return img.crop(box).resize((width, height), Image.Resampling.LANCZOS)


def encode(img: Image.Image, path: Path, budget: int) -> int:
    for quality in (88, 84, 80, 76, 72, 68, 64):
        img.save(path, "WEBP", quality=quality, method=6)
        if path.stat().st_size <= budget:
            return quality
    return quality


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()

    rows = load_rows()
    source = Path(args.source)
    out = Path(args.out)
    report: list[dict] = []

    for file in sorted(source.glob("*")):
        if file.suffix.lower() not in {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp"}:
            continue
        row = rows.get(file.stem + ".webp") or rows.get(file.stem)
        if row is None:
            print(f"skip  {file.name}  (no matching CSV row)")
            continue
        width, height = int(row["width"]), int(row["height"])
        budget = BUDGET[row["asset_type"]]
        destination = out / row["filename"]
        if destination.exists() and not args.force:
            print(f"skip  {destination.name}  (exists, use --force)")
            continue

        img = ImageOps.exif_transpose(Image.open(file)).convert("RGB")
        img = safe_crop(img, width, height)
        if args.dry_run:
            print(f"would write {destination}  {width}x{height}  budget {budget:,}B")
            continue

        destination.parent.mkdir(parents=True, exist_ok=True)
        quality = encode(img, destination, budget)
        report.append(
            {
                "asset_id": row["asset_id"],
                "file": row["save_path"],
                "source": file.name,
                "width": width,
                "height": height,
                "bytes": destination.stat().st_size,
                "webp_quality": quality,
                "sha256": hashlib.sha256(destination.read_bytes()).hexdigest(),
                "alt_text": row["alt_text"],
                "target_url_path": row["target_url_path"],
            }
        )
        print(f"wrote {destination.name}  {width}x{height}  q{quality}  {destination.stat().st_size:,}B")

    if report:
        manifest = out.parent / "beauty-ingest-manifest.json"
        manifest.write_text(json.dumps(report, indent=2) + "\n")
        print(f"\nmanifest: {manifest}  ({len(report)} assets)")


if __name__ == "__main__":
    main()
