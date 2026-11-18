#!/usr/bin/env python3
"""Record an installed category image in the department ledger.

The ledger is the only trustworthy answer to "what is actually live, at what size, from
which revision". It lives under alaya/production/<dept>/ on purpose: .cache/ is excluded
from snapshots, so a ledger kept there would silently disappear.

Usage:
  python record_asset.py --dept health-wellness --node ALY00138 --type category_card \
      --file public/images/categories/health-wellness/x.webp --note "..." [--status draft]
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[2]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dept", required=True, help="folder name, e.g. health-wellness")
    ap.add_argument("--node", required=True)
    ap.add_argument("--type", required=True)
    ap.add_argument("--file", required=True)
    ap.add_argument("--note", default="")
    ap.add_argument("--status", default="QA passed")
    a = ap.parse_args()

    fp = (ROOT / a.file).resolve()
    if not fp.is_file():
        raise SystemExit(f"missing file: {fp}")

    from PIL import Image

    with Image.open(fp) as im:
        w, h = im.size

    ledger_dir = ROOT / "alaya" / "production" / a.dept
    ledger_dir.mkdir(parents=True, exist_ok=True)
    path = ledger_dir / "approved.json"
    data = json.loads(path.read_text()) if path.exists() else {}
    data[a.node] = {
        "status": a.status,
        "asset_id": f"{a.node}-{a.type}",
        "file": "/" + str(fp.relative_to(ROOT / "public")),
        "width": w,
        "height": h,
        "bytes": fp.stat().st_size,
        "sha256": hashlib.sha256(fp.read_bytes()).hexdigest(),
        "qa_note": a.note,
    }
    path.write_text(json.dumps(dict(sorted(data.items())), indent=1, ensure_ascii=False) + "\n")
    print(f"{a.node} {w}x{h} {fp.stat().st_size/1024:.1f} KB -> {path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
