#!/usr/bin/env python3
"""
Cut the converted feed into import-ready chunks.

The import panel takes one submission at a time, and two ceilings decide how big
a submission can be:

  * IMAGES — image intake downloads at most 400 images per run, and rows whose
    image is still an external URL are refused on apply. So a chunk must hold
    fewer than 400 rows that have an image.
  * MEMORY — the panel refuses a submission that projects over
    IMPORT_MEM_BUDGET_MIB. The projection is published in the refusal itself.

Every chunk is a complete CSV with the full 62-column header, so each one can be
uploaded on its own, in order, with no editing.

Usage:
  python3 scripts/split-import-chunks.py <full.csv> <out-dir> [--rows 380]
"""

import csv
import os
import sys

CHUNK_DEFAULT = 380  # under the 400-image intake ceiling


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    src, outdir = sys.argv[1], sys.argv[2]
    per = CHUNK_DEFAULT
    if "--rows" in sys.argv:
        per = int(sys.argv[sys.argv.index("--rows") + 1])

    os.makedirs(outdir, exist_ok=True)

    with open(src, newline="", encoding="utf-8") as f:
        rdr = csv.reader(f)
        header = next(rdr)
        total = 0
        chunk_no = 1
        buf = []

        def flush():
            nonlocal chunk_no, buf
            if not buf:
                return
            name = os.path.join(outdir, f"feed-01-part-{chunk_no:03d}-of-999.csv")
            with open(name, "w", newline="", encoding="utf-8") as out:
                w = csv.writer(out, quoting=csv.QUOTE_MINIMAL)
                w.writerow(header)
                w.writerows(buf)
            print(f"  {os.path.basename(name)}: {len(buf)} rows", flush=True)
            chunk_no += 1
            buf = []

        for row in rdr:
            if not any(row):
                continue
            buf.append(row)
            total += 1
            if len(buf) >= per:
                flush()
        flush()

    parts = chunk_no - 1
    # Rename to the true part count now that it is known.
    for i in range(1, parts + 1):
        old = os.path.join(outdir, f"feed-01-part-{i:03d}-of-999.csv")
        new = os.path.join(outdir, f"feed-01-part-{i:03d}-of-{parts:03d}.csv")
        os.replace(old, new)

    print(f"\n{total} rows -> {parts} chunks of {per} in {outdir}")


if __name__ == "__main__":
    main()
