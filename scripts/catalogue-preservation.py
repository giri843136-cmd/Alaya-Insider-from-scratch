#!/usr/bin/env python3
"""Offline SQLite backup and privacy-conscious catalogue preservation manifest.

Run on a consistent, private copy of the actual database. Never run application
initialization; this tool opens the source read-only and never alters it.
"""
import argparse
import hashlib
import json
import os
import sqlite3
import sys
from pathlib import Path

TABLES = ('products', 'categories', 'brands', 'product_images', 'affiliate_links')
REPOSITORY = Path(__file__).resolve().parents[1]


def external_destination(destination):
    target = Path(destination).resolve()
    if target == REPOSITORY or REPOSITORY in target.parents:
        raise ValueError('Destination must be outside the application working directory')
    return target


def digest(value):
    return hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True,
                                     separators=(',', ':'), default=str).encode()).hexdigest()


def connect_readonly(path):
    path = Path(path).resolve(strict=True)
    return sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)


def backup(source, target):
    target = external_destination(target)
    if target.exists():
        raise ValueError('Backup destination already exists; refusing to overwrite')
    if not target.parent.is_dir():
        raise ValueError('Backup destination directory does not exist')
    # Exclusive creation prevents accidental overwrite, even in a race.
    fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    try:
        with connect_readonly(source) as src, sqlite3.connect(target) as dst:
            src.backup(dst)
            if dst.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise ValueError('Backup integrity check failed')
    except Exception:
        target.unlink(missing_ok=True)
        raise


def manifest(source):
    result = {'format': 1, 'tables': {}}
    with connect_readonly(source) as db:
        db.row_factory = sqlite3.Row
        db.execute('BEGIN')  # one consistent view across all tables
        names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        for table in TABLES:
            if table not in names:
                result['tables'][table] = {'missing': True}
                continue
            columns = [r[1] for r in db.execute(f'PRAGMA table_info("{table}")')]
            if 'id' not in columns:
                raise ValueError(f'{table} has no id column')
            # Hash complete rows, not just counts. This catches changed IDs,
            # taxonomy, image references, prices, SEO and affiliate fields.
            rows = {}
            statuses = {}
            for row in db.execute(f'SELECT * FROM "{table}"'):
                record = dict(row)
                key = str(record['id'])
                if key in rows:
                    raise ValueError(f'duplicate ID in {table}')
                rows[key] = digest(record)
                if table == 'products':
                    status = str(record.get('status') or '(unset)')
                    statuses[status] = statuses.get(status, 0) + 1
            item = {'count': len(rows), 'columns': sorted(columns), 'rows': rows}
            if table == 'products':
                item['statuses'] = statuses
            result['tables'][table] = item
        db.rollback()
    return result


def compare(before, after):
    if before.get('format') != 1 or after.get('format') != 1:
        raise ValueError('Unsupported manifest format')
    changes = {}
    for table in TABLES:
        a, b = before['tables'][table], after['tables'][table]
        if a.get('missing') or b.get('missing'):
            changes[table] = {'baseline_missing': bool(a.get('missing')), 'current_missing': bool(b.get('missing'))}
            continue
        old, new = a['rows'], b['rows']
        changes[table] = {'before': len(old), 'after': len(new),
                          'removed': sorted(old.keys() - new.keys()),
                          'added': sorted(new.keys() - old.keys()),
                          'changed': sorted(k for k in old.keys() & new.keys() if old[k] != new[k]),
                          'schema_changed': a['columns'] != b['columns']}
    return changes


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='action', required=True)
    p = sub.add_parser('backup'); p.add_argument('database'); p.add_argument('destination')
    p = sub.add_parser('snapshot'); p.add_argument('database'); p.add_argument('destination')
    p = sub.add_parser('compare'); p.add_argument('baseline'); p.add_argument('current')
    args = parser.parse_args()
    if args.action == 'backup':
        backup(args.database, args.destination)
        print('Backup created and integrity checked.')
    elif args.action == 'snapshot':
        data = manifest(args.database)
        # Never overwrite a baseline. Manifests contain IDs and should be kept private.
        destination = external_destination(args.destination)
        fd = os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as output:
            json.dump(data, output, indent=2, ensure_ascii=False)
            output.write('\n')
        print('Manifest created. Keep it private; it contains record IDs.')
    else:
        with open(args.baseline, encoding='utf-8') as f: baseline = json.load(f)
        with open(args.current, encoding='utf-8') as f: current = json.load(f)
        changes = compare(baseline, current)
        print(json.dumps(changes, indent=2))
        if any(v.get('baseline_missing') or v.get('current_missing') or v.get('added') or v.get('removed') or v.get('changed') or v.get('schema_changed') for v in changes.values()):
            return 1
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, sqlite3.Error, ValueError, KeyError, json.JSONDecodeError) as exc:
        print(f'Preservation check failed: {exc}', file=sys.stderr)
        sys.exit(2)
