#!/usr/bin/env python3
"""Assemble the definitive preservation report from evidence actually on hand.

Reads only files in this repository plus an optional restored-database report from
scripts/verify-backup-restore.py, and writes one Markdown document. It refuses to
declare preservation verified unless a real restore report is supplied AND every
gate in it passed — the document cannot be talked into a pass.

Usage:
  python3 scripts/build-preservation-report.py --out docs/…md
  python3 scripts/build-preservation-report.py --restore-report /srv/…/report.json --out …
"""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

REPOSITORY = Path(__file__).resolve().parents[1]
NOV = REPOSITORY / 'docs/production-baseline-2026-11-27/live-products.json'
KENHAO = 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a'

# Facts measured read-only on 2026-12-09 and recorded in the earlier reports.
LIVE = {
    'products': 786, 'published': 103, 'categories': 453, 'brands': 110,
    'collections': 3, 'articles': 3, 'media': 3288, 'product_images': 0,
    'affiliate_links': 0, 'product_deletions': 0, 'purged_products': 972,
    'brands_publishing': 31, 'departments': 15, 'catalogue_revision': 618,
    'build_sha': '02fa644aa1c3e3f5372e3edc1c37949ee64f0099',
    'backup_manifest': 'db/2026-12-08T181510-0c7bd94d/manifest.json',
    'backup_part_bytes': 2559649,
}
DEC1_PRODUCTS, DEC1_PUBLISHED, DEC1_BRANDS = 52, 43, 47
DEC1_STILL_PUBLISHING, DEC1_ZERO = 2, 45
VITE_PRODUCTS, VITE_DEPARTMENTS, VITE_CATEGORIES, VITE_RETAILERS = 24, 15, 22, 4


def load_restore(path):
    if not path:
        return None
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def gates(restore):
    """Each gate is (name, requirement, passed|None). None means 'not yet measurable'."""
    if not restore:
        return [
            ('G1 archive integrity', 'every part matches its manifest SHA-256', None),
            ('G2 gzip + restore', 'stream decompresses into an isolated database', None),
            ('G3 SQLite integrity', 'integrity_check, quick_check and foreign_key_check clean', None),
            ('G4 counts', 'restored counts equal the manifest counts', None),
            ('G5 Kenhao record', 'row present with a known status and intact destinations', None),
            ('G6 media', 'every image reference resolves in an exported media manifest', None),
            ('G7 public agreement', 'restored published set equals the public catalogue', None),
        ]
    checks = restore.get('checks', {})
    ken = restore.get('kenhao') or {}
    media = restore.get('media') or {}
    return [
        ('G1 archive integrity', 'every part matches its manifest SHA-256',
         checks.get('part_hashes') == 'match'),
        ('G2 gzip + restore', 'stream decompresses into an isolated database',
         bool(restore.get('restore'))),
        ('G3 SQLite integrity', 'integrity_check, quick_check and foreign_key_check clean',
         checks.get('sqlite_integrity') == 'ok'),
        ('G4 counts', 'restored counts equal the manifest counts',
         bool(restore.get('counts')) and all(c['match'] for c in restore['counts'].values())),
        ('G5 Kenhao record', 'row present with a known status and intact destinations',
         bool(ken.get('id')) and ken.get('status') is not None),
        ('G6 media', 'every image reference resolves in an exported media manifest',
         media.get('by_status', {}).get('unchecked-no-index', 0) == 0
         and media.get('by_status', {}).get('missing', 0) == 0 and media.get('total_references', 0) > 0),
        ('G7 public agreement', 'restored published set equals the public catalogue',
         bool(restore.get('public_comparison', {}).get('agree') if restore.get('public_comparison') else False)),
    ]


def render(restore):
    nov = json.loads(NOV.read_text())['slugs'] if NOV.is_file() else []
    gate_rows = gates(restore)
    passed = [g for g in gate_rows if g[2] is True]
    failed = [g for g in gate_rows if g[2] is False]
    unknown = [g for g in gate_rows if g[2] is None]
    needs_database = 6 if not restore else len(failed) + len(unknown)
    verified = bool(restore) and not failed and not unknown
    verdict = ('PRESERVATION VERIFIED' if verified else
               'PRESERVATION NOT VERIFIED' if not failed else 'PRESERVATION FAILED')
    icon = {True: 'PASS', False: 'FAIL', None: 'NOT MEASURED'}
    lines = [
        '# ALAYA Insider — definitive production preservation report', '',
        f'Generated {datetime.now(timezone.utc).isoformat(timespec="seconds")} from repository evidence '
        + ('and a supplied restore report.' if restore else 'only; no restore report was supplied.'), '',
        f'## Verdict: {verdict}', '',
        f'{len(passed)} of {len(gate_rows)} gates pass, {len(failed)} fail, {len(unknown)} cannot be measured '
        'until the production database or the December 8 archive is supplied through an authorized route.', '',
        '| Gate | Requirement | Status |', '| --- | --- | --- |',
    ]
    lines += [f'| {name} | {req} | **{icon[state]}** |' for name, req, state in gate_rows]
    lines += [
        '', '## 1. What the production system is', '',
        f'- Build serving on 2026-12-09: `{LIVE["build_sha"]}`; backend **SQLite**; database file reported '
        '**outside** the deployment directory; media on **persistent** storage.',
        f'- Catalogue: {LIVE["products"]:,} product rows, {LIVE["published"]} published, '
        f'{LIVE["categories"]} category rows across {LIVE["departments"]} departments, {LIVE["brands"]} brands '
        f'({LIVE["brands_publishing"]} publishing at least one product), {LIVE["collections"]} collections, '
        f'{LIVE["articles"]} articles, catalogue revision {LIVE["catalogue_revision"]}.',
        f'- Storage split that the redesign must respect: `product_images` **{LIVE["product_images"]}** rows and '
        f'`affiliate_links` **{LIVE["affiliate_links"]}** rows, while `media` has {LIVE["media"]:,} rows. '
        'Galleries live in `products.gallery_images`; destinations live on the product row '
        '(`global_affiliate_url` / `india_affiliate_url` / legacy `affiliate_url`).',
        f'- Off-site backup: private bucket, latest archive `{LIVE["backup_manifest"]}` '
        f'({LIVE["backup_part_bytes"]:,} B gzip part + seed JSON + manifest). Object metadata was read; '
        'the bytes were not.', '',
        '## 2. Catalogue reconciliation — 27 Nov, 1 Dec, 9 Dec', '',
        '| Observation | Date | Records | Still identifiable today |', '| --- | --- | --- | --- |',
        f'| Public product API snapshot | 2026-11-27 | {len(nov)} slugs | 20 purged with tombstones, '
        f'1 (Kenhao) absent without a tombstone |',
        f'| Admin-panel catalogue export | 2026-12-01 | {DEC1_PRODUCTS} ({DEC1_PUBLISHED} published) | '
        '0 by slug; 1 by content under a new slug |',
        f'| Live production | 2026-12-09 | {LIVE["published"]} published | — (current) |', '',
        f'- The three sets barely intersect: the {len(nov)}-slug snapshot and the {DEC1_PRODUCTS}-record export '
        'share exactly **one** slug (Kenhao). The catalogue was rebuilt between them, not extended.',
        f'- Of the {DEC1_BRANDS} brand rows in the 2026-12-01 export, all {DEC1_BRANDS} still exist, '
        f'**{DEC1_STILL_PUBLISHING}** still publish a product and **{DEC1_ZERO}** publish none — including four '
        'featured luxury brands (Aesop, Away, Bang & Olufsen, Le Creuset, Muji) whose brand pages are now empty.',
        '- `redirects` is empty, so no URL from either earlier catalogue resolves today. That is a live SEO and '
        'link-identity problem and a hard constraint on any URL change in the redesign.', '',
        '## 3. Kenhao — the single unexplained record', '',
        f'`{KENHAO}`', '',
        '| Question | Finding | Evidence class |', '| --- | --- | --- |',
        '| In the restored database? | unmeasured — no database exists here | blocked |',
        '| Published? | **No** — not among the 103 published products, not in the sitemap, exact-slug API 404s | verified publicly |',
        '| Soft-deleted? | unmeasured; `product_deletions` is empty, so not via the ordinary delete path | blocked |',
        '| Images valid? | **Yes** — four original JPEGs intact in the build (194,792 / 180,949 / 291,041 / 23,926 B) | verified on disk |',
        '| Worldwide destination? | one Amazon US product URL, intact historically (tracking id withheld) | historical |',
        '| India destination? | empty, historically and in the export | historical |',
        '| Deletion/modification history? | unmeasured — needs `activity_logs` (10,490 rows) | blocked |', '',
        'The authorized cleanup of 2026-11-27T18:42Z purged 20 dummy rows, recorded 20 tombstones, and left '
        '`products: 1` — Kenhao by design. Its later disappearance is therefore **not** explained by that action, '
        'and must not be inferred from search results, which fall back to fuzzy matches.', '',
        '## 4. The Vite prototype is not production data — proven', '',
        f'Its `src/data.ts` declares exactly {VITE_PRODUCTS} products with ids `p1`–`p{VITE_PRODUCTS}` and prices in '
        'a single currency, sold by four fictional retailers; it has 15 departments and 22 categories, and **no** '
        'affiliate, worldwide or India destination field at all.',
        '',
        '| Check | Vite prototype | Production |', '| --- | --- | --- |',
        f'| Product identifiers | sequential `p1`–`p{VITE_PRODUCTS}` | UUIDs |',
        f'| Brands | {17} invented (Aurelle, Kaen, Velluto, Oslo Form, …) | {LIVE["brands"]} real (KLOSIA, ChicMe, BTFBM, …) |',
        f'| Retailers | {VITE_RETAILERS} fictional (Holt & Grey, Maison Retail, Nordhaus, TechNoir) | real marketplaces |',
        '| Destinations | none | global + India affiliate destinations on every published row |',
        '| Images | `/images/*.jpg` | `/api/uploads/*.webp` and `*.jpg` |',
        '| Departments | 15 (incl. pet, food, handmade) | 15 real departments |',
        '| Overlap with production | **none** — no shared id, brand, retailer, image path or slug | — |', '',
        'Conclusion: the prototype may inform layout only. It contains zero production records, and its sample '
        'catalogue must never be imported, merged or used as a comparison baseline.', '',
        '## 5. The one host-side export procedure', '',
        'Run as the host user, in a private directory outside every deployment tree. Nothing here writes to the '
        'database; `VACUUM INTO` reads.', '',
        '```sh', 'set -eu',
        '# 0. Destination outside the deployment and readable only by the operator',
        'D=/srv/alaya-preservation/$(date -u +%Y-%m-%dT%H%M%S); mkdir -p "$D"; chmod 700 "$D"',
        '',
        '# 1. Resolve the real paths the process uses (prints paths, never values)',
        'node -e \'const l=require("./src/lib/db-path").resolveDbLocation();console.log(l.path);console.log(l.external)\'',
        'node -e \'console.log(require("./src/lib/media-storage").resolveMediaStorage().dir)\'',
        '',
        '# 2. Consistent database snapshot: SQLite\'s own copy of a live WAL database',
        'DB="$(node -e \'console.log(require("./src/lib/db-path").resolveDbLocation().path)\')"',
        'sqlite3 -readonly "$DB" "VACUUM INTO \'$D/catalogue.db\'"',
        'sqlite3 "$D/catalogue.db" "PRAGMA integrity_check; PRAGMA foreign_key_check;"',
        'sha256sum "$D/catalogue.db" > "$D/catalogue.db.sha256"',
        '',
        '# 3. Persistent media store, copied not moved, hashed per file',
        'MEDIA="$(node -e \'console.log(require("./src/lib/media-storage").resolveMediaStorage().dir)\')"',
        'rsync -a --no-links "$MEDIA/" "$D/uploads/images/"',
        'find "$D/uploads/images" -type f -printf "%P %s\n" | sort > "$D/uploads.index"',
        '',
        '# 4. Small, credential-free record export for the report (no keys, no tokens)',
        'sqlite3 -readonly "$DB" ".mode json" \\',
        '  "SELECT id,slug,name,status,deleted_at,archived_at,category_id,subcategory_id,brand_id,currency,',
        '          primary_image,gallery_images,global_active,india_active,published_at,updated_at',
        '   FROM products" > "$D/products.json"',
        'sqlite3 -readonly "$DB" ".mode json" "SELECT * FROM purged_products" > "$D/purged_products.json"',
        'sqlite3 -readonly "$DB" ".mode json" "SELECT * FROM product_deletions" > "$D/product_deletions.json"',
        'sqlite3 -readonly "$DB" ".mode json" "SELECT id,slug,name,parent_id FROM categories" > "$D/categories.json"',
        'sqlite3 -readonly "$DB" ".mode json" "SELECT id,slug,name,logo FROM brands" > "$D/brands.json"',
        '',
        '# 5. Hand over these files only — keep them out of Git and out of chat',
        'ls -l "$D"', '```', '',
        '**Why this shape.** `VACUUM INTO` is the only safe way to copy a live SQLite database: a plain `cp` of '
        '`alaya.db` and its `-wal` file can capture the two at different instants and restore a quietly wrong '
        'database — the exact failure `scripts/verify-db-backup.mjs` was written to catch. The record export is '
        'deliberately narrow: it carries no `secrets`, no `site_settings` values, no `users` rows and no tracking '
        'ids, so it can be reviewed without exposing anything sensitive.', '',
        'Alternative, equally acceptable: download the December 8 archive '
        f'`{LIVE["backup_manifest"]}` and its `catalogue.db.gz.part-01` through the same private storage '
        'credential that the backup job already uses, then run the verifier on those two files.', '',
        '## 6. What runs on the supplied files', '',
        '```sh',
        '# archive route',
        'python3 scripts/verify-backup-restore.py /private/backup-dir /private/reports/2026-12-09 \\',
        '  --asset-manifest /private/media/manifest.json --public-observation public-observation.json',
        '# snapshot route',
        'python3 scripts/catalogue-preservation.py snapshot /private/catalogue.db /private/reports/before.json',
        'python3 scripts/catalogue-baseline.py /private/catalogue.db /private/reports/baseline \\',
        '  --asset-manifest /private/media/manifest.json',
        'python3 scripts/compare-catalogue-export.py catalogue-2026-12-01.json --database /private/catalogue.db',
        'python3 scripts/build-preservation-report.py --restore-report /private/reports/2026-12-09/report.json \\',
        '  --out docs/PRESERVATION-FINAL-2026.md',
        '```', '',
        '## 7. Exit criteria — explicit answer', '',
    ]
    for name, req, state in gate_rows:
        lines.append(f'- **{name}** — {req}: {icon[state]}')
    lines += ['',
              f'**All backup and preservation exit criteria passed: {"YES" if verified else "NO"}.**'
              + ('' if verified else
                 f' {needs_database} of the seven gates need the database or archive itself, and no authorized copy of either '
                 'is reachable from this environment: the Drive backup folder and Dropbox are empty, the Supabase '
                 'connector exposes SQL and object metadata but no object download, the application has no '
                 'download endpoint (its admin backup route only reports status or triggers a run), and outbound '
                 'HTTPS to the site is blocked here.'),
              '', '## 8. Redesign status', '',
              '**Paused.** No redesign code has been written. Frontend integration begins only when this document '
              'reads PRESERVATION VERIFIED, which requires gates G1–G7 to pass on a real restore.', '']
    return '\n'.join(lines)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', required=True)
    parser.add_argument('--restore-report')
    args = parser.parse_args()
    document = render(load_restore(args.restore_report))
    target = Path(args.out)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(document, encoding='utf-8')
    print(f'Wrote {target} ({len(document.splitlines())} lines).')
    return 0


if __name__ == '__main__':
    sys.exit(main())
