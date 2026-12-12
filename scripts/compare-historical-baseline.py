#!/usr/bin/env python3
"""Compare a read-only catalogue baseline with the historical production snapshot.

The comparison target is `docs/production-baseline-2026-11-27/live-products.json`,
captured from the public read-only product API on 2026-11-27. The Drive Vite
prototype is deliberately NOT a target: its own report says it holds sample data.

Input is `products.csv` from scripts/catalogue-baseline.py (or the same columns).
Exit code 1 means a historical product is missing, unpublished or changed, or the
baseline lacks the columns needed to judge. Anything not covered by the historical
snapshot is reported as unverified, never as preserved.
"""
import argparse
import csv
import json
import os
import sys
from pathlib import Path

REPOSITORY = Path(__file__).resolve().parents[1]
DEFAULT_HISTORY = REPOSITORY / 'docs' / 'production-baseline-2026-11-27' / 'live-products.json'


def load_history(path):
    with open(path, encoding='utf-8') as f:
        history = json.load(f)
    if not history.get('slugs'):
        raise ValueError('Historical baseline has no slugs')
    return history


def compare(products_csv, history):
    with open(products_csv, encoding='utf-8', newline='') as f:
        rows = list(csv.DictReader(f))
    required = {'slug', 'name', 'status', 'brand_name', 'category_path', 'primary_image'}
    missing_columns = sorted(required - set(rows[0].keys() if rows else []))
    if missing_columns:
        raise ValueError(f'Baseline lacks columns: {", ".join(missing_columns)}')
    by_slug = {}
    for row in rows:
        by_slug.setdefault(row['slug'], []).append(row)
    history_slugs = history['slugs']
    known = history.get('genuineProduct') or {}
    report = {'historical_captured_at': history.get('capturedAt'),
              'historical_served_sha': history.get('servedSha'),
              'historical_count': len(history_slugs), 'baseline_count': len(rows),
              'missing': [], 'unpublished': [], 'changed': [], 'present': [],
              'unverified_count': 0, 'duplicate_slugs': sorted(s for s, v in by_slug.items() if len(v) > 1)}
    for slug in history_slugs:
        matches = by_slug.get(slug)
        if not matches:
            report['missing'].append(slug)
            continue
        row = matches[0]
        if row.get('status') != 'published':
            report['unpublished'].append({'slug': slug, 'status': row.get('status')})
        differences = {}
        if slug == known.get('slug'):
            for field, key in (('name', 'name'), ('brand_name', 'brand'),
                               ('category_path', 'category'), ('primary_image', 'primaryImage')):
                expected = known.get(key)
                if expected not in (None, '') and row.get(field) != expected:
                    differences[field] = {'historical': expected, 'baseline': row.get(field)}
        if differences:
            report['changed'].append({'slug': slug, 'fields': differences})
        else:
            report['present'].append(slug)
    report['unverified_count'] = len(rows) - sum(
        1 for row in rows if row['slug'] in set(history_slugs))
    report['verdict'] = 'fail' if (report['missing'] or report['unpublished']
                                  or report['changed'] or report['duplicate_slugs']) else 'pass'
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('products_csv')
    parser.add_argument('--history', default=str(DEFAULT_HISTORY))
    parser.add_argument('--report', help='optional path outside this checkout')
    args = parser.parse_args()
    report = compare(args.products_csv, load_history(args.history))
    if args.report:
        target = Path(args.report).resolve()
        if target == REPOSITORY or REPOSITORY in target.parents:
            raise ValueError('Report must be written outside the application working directory')
        fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(report, f, indent=2); f.write('\n')
    print(json.dumps(report, indent=2))
    return 0 if report['verdict'] == 'pass' else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, json.JSONDecodeError) as exc:
        print(f'Historical comparison failed: {exc}', file=sys.stderr)
        sys.exit(2)
