#!/usr/bin/env python3
"""Compare a restored database (or a products.csv baseline) with a historical
admin-panel catalogue export such as the 2026-12-01 Drive snapshot.

The export is a real record-level observation — a different kind of evidence from
the public API baseline, because it was written by the app itself and keeps the
fields the public allow-list hides (status, destinations, gallery references).

Reported per product: present / changed fields / missing, plus tombstones from the
export itself. Query strings on affiliate destinations are stripped before
reporting, so no tracking parameter is copied anywhere.
"""
import argparse
import csv
import json
import os
import sqlite3
import sys
from pathlib import Path
from urllib.parse import urlsplit

REPOSITORY = Path(__file__).resolve().parents[1]
COMPARED = ('name', 'status', 'currency', 'primary_image', 'global_affiliate_url',
            'india_affiliate_url', 'seo_title', 'category_slug', 'brand_slug')


def host_only(value):
    if not value or not isinstance(value, str):
        return ''
    parts = urlsplit(value.strip())
    return f'{parts.scheme}://{parts.netloc}{parts.path}' if parts.scheme else value


def load_export(path):
    with open(path, encoding='utf-8') as f:
        export = json.load(f)
    products = export.get('products')
    if not isinstance(products, list):
        raise ValueError('export has no products list')
    return export, {p['slug']: p for p in products if p.get('slug')}


def restored_rows(db_path):
    with sqlite3.connect(Path(db_path).resolve(strict=True).as_uri() + '?mode=ro', uri=True) as db:
        db.row_factory = sqlite3.Row
        names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if 'products' not in names:
            raise ValueError('database has no products table')
        rows = [dict(r) for r in db.execute('SELECT * FROM products')]
        tombstones = {'purged_products': set(), 'product_deletions': set()}
        if 'purged_products' in names:
            tombstones['purged_products'] = {r[0] for r in db.execute('SELECT slug FROM purged_products')}
        if 'product_deletions' in names:
            tombstones['product_deletions'] = {r[0] for r in db.execute('SELECT slug FROM product_deletions')}
    return {r['slug']: r for r in rows}, tombstones


def csv_rows(path):
    with open(path, encoding='utf-8', newline='') as f:
        return {r['slug']: r for r in csv.DictReader(f)}, {'purged_products': set(), 'product_deletions': set()}


def compare(history, current, tombstones, kenhao_slug=None):
    report = {'compared_fields': list(COMPARED), 'present': [], 'changed': [], 'missing': [],
              'tombstoned': [], 'added_since_export': 0, 'verdict': 'pass'}
    for slug, before in history.items():
        after = current.get(slug)
        if not after:
            if slug in tombstones['purged_products'] or slug in tombstones['product_deletions']:
                report['tombstoned'].append({'slug': slug,
                                             'tombstone': 'purged_products' if slug in tombstones['purged_products']
                                             else 'product_deletions'})
            else:
                report['missing'].append(slug)
                if slug == kenhao_slug:
                    report['kenhao_missing_without_tombstone'] = True
            continue
        differences = {}
        for field in COMPARED:
            old, new = before.get(field), after.get(field)
            if field.endswith('_url'):
                old, new = host_only(old), host_only(new)
            if field == 'seo_title':
                old, new = (old or '').strip(), (new or '').strip()
            if str(old or '') != str(new if new is not None else ''):
                differences[field] = {'export': old, 'restored': new}
        if differences:
            report['changed'].append({'slug': slug, 'fields': differences})
        else:
            report['present'].append(slug)
    report['added_since_export'] = len(set(current) - set(history))
    report['verdict'] = 'fail' if (report['missing'] or report['changed']
                                   or report.get('kenhao_missing_without_tombstone')) else 'pass'
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('export', help='historical admin-panel catalogue JSON')
    parser.add_argument('--database', help='restored SQLite database (read-only)')
    parser.add_argument('--products-csv', help='products.csv from scripts/catalogue-baseline.py')
    parser.add_argument('--report', help='optional output path outside this checkout')
    parser.add_argument('--kenhao', default='kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a')
    args = parser.parse_args()
    if not args.database and not args.products_csv:
        parser.error('supply --database or --products-csv')
    export, history = load_export(args.export)
    current, tombstones = (restored_rows(args.database) if args.database else csv_rows(args.products_csv))
    report = compare(history, current, tombstones, args.kenhao)
    report['export_metadata'] = {k: export.get(k) for k in ('generated_at', 'source', 'note', 'version')}
    if args.report:
        target = Path(args.report).resolve()
        if target == REPOSITORY or REPOSITORY in target.parents:
            raise ValueError('Report must be written outside the application working directory')
        fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(report, f, indent=2, ensure_ascii=False)
            f.write('\n')
    print(json.dumps({k: report[k] for k in ('verdict', 'present', 'changed', 'missing', 'tombstoned',
                                             'added_since_export')} if k != 'present'
                     else {'present': len(report['present'])}, indent=2))
    return 0 if report['verdict'] == 'pass' else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, sqlite3.Error, json.JSONDecodeError) as exc:
        print(f'Catalogue export comparison failed: {exc}', file=sys.stderr)
        sys.exit(2)
