#!/usr/bin/env python3
"""Verify, restore and audit an ALAYA Insider off-site backup — offline only.

Executes the whole chain against FILES the operator supplies (downloaded parts +
manifest.json), never against production:

  1. manifest validation (format, part names/sequence/prefix, sha256, sizes)
  2. per-part SHA-256 and byte-size verification
  3. streaming gunzip of the concatenated parts, with declared sizes checked
  4. restore into a fresh isolated temporary directory (outside this checkout)
  5. PRAGMA integrity_check / quick_check / foreign_key_check on the restore
  6. table-by-table counts compared with the manifest's own counts
  7. the 21 historical production products, including full Kenhao detail:
     existence, status, soft-delete, deletions/tombstones, images, both
     destinations (hosts only — never a query string or tracking id)
  8. optional comparison of restored published rows with a saved public
     observation, and optional media reconciliation against an asset manifest

Writes report.json + report.md to a new output directory. Never modifies the
input files, never opens the live database, never contacts production.
"""
import argparse
import gzip
import hashlib
import json
import os
import re
import shutil
import sqlite3
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

REPOSITORY = Path(__file__).resolve().parents[1]
PART_RE = re.compile(r'^db/(\d{4}-\d{2}-\d{2}(?:T\d{6}-[a-f0-9]{8})?)/catalogue\.db\.gz\.part-(\d{2})$')
MAX_PARTS = 64
MAX_PART_BYTES = 128 * 1024 * 1024
MAX_GZIP_BYTES = 2 * 1024 * 1024 * 1024
MAX_DB_BYTES = 8 * 1024 * 1024 * 1024
KENHAO = 'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a'
HISTORY = REPOSITORY / 'docs' / 'production-baseline-2026-11-27' / 'live-products.json'
SECRET_FIELDS = {'tracking_id', 'global_tracking_id', 'india_tracking_id', 'affiliate_network',
                 'global_affiliate_network', 'india_affiliate_network'}


class Failure(Exception):
    pass


def external(path, what='path'):
    target = Path(path).resolve()
    if target == REPOSITORY or REPOSITORY in target.parents:
        raise Failure(f'{what} must be outside the application working directory')
    return target


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def host_only(url):
    """Origin + path, query and fragment dropped: affiliate parameters never leak."""
    if not url or not isinstance(url, str):
        return None
    parts = urlsplit(url.strip())
    if not parts.scheme:
        return url.split('?')[0].split('#')[0] or None
    return f'{parts.scheme}://{parts.netloc}{parts.path}'


def load_manifest(path):
    with open(path, encoding='utf-8') as f:
        manifest = json.load(f)
    if not isinstance(manifest, dict):
        raise Failure('manifest is not an object')
    if manifest.get('format') != 1:
        raise Failure('unsupported manifest format')
    parts = manifest.get('parts')
    if not isinstance(parts, list) or not parts:
        raise Failure('manifest lists no parts')
    if len(parts) > MAX_PARTS:
        raise Failure('manifest lists too many parts')
    prefix, seen = None, 0
    for part in parts:
        match = PART_RE.match(str(part.get('name', '')))
        if not match:
            raise Failure('part name is not a backup part path')
        folder, index = match.group(1), int(match.group(2))
        if prefix is None:
            prefix = f'db/{folder}'
        if f'db/{folder}' != prefix:
            raise Failure('parts come from different backups')
        seen += 1
        if index != seen:
            raise Failure('parts are not a gap-free sequence')
        size = part.get('bytes')
        if not isinstance(size, int) or size <= 0 or size > MAX_PART_BYTES:
            raise Failure('part size out of bounds')
        if not re.fullmatch(r'[a-f0-9]{64}', str(part.get('sha256', ''))):
            raise Failure('part has no valid sha256')
    total = sum(p['bytes'] for p in parts)
    if total > MAX_GZIP_BYTES:
        raise Failure('archive exceeds the compressed size limit')
    if isinstance(manifest.get('gzip_bytes'), int) and manifest['gzip_bytes'] != total:
        raise Failure('manifest gzip_bytes disagrees with its parts')
    db_bytes = manifest.get('database_bytes')
    if isinstance(db_bytes, int) and db_bytes > MAX_DB_BYTES:
        raise Failure('declared database size exceeds the limit')
    manifest['_prefix'] = prefix
    return manifest


def verify_parts(manifest, parts_dir):
    results, ok = [], True
    for part in manifest['parts']:
        path = Path(parts_dir) / part['name']
        if not path.is_file():
            results.append({'name': part['name'], 'status': 'missing'})
            ok = False
            continue
        size, digest = path.stat().st_size, sha256_file(path)
        size_ok, sha_ok = size == part['bytes'], digest == part['sha256']
        results.append({'name': part['name'], 'bytes': size, 'expected_bytes': part['bytes'],
                        'sha256': digest, 'sha256_ok': sha_ok, 'size_ok': size_ok,
                        'status': 'ok' if size_ok and sha_ok else 'mismatch'})
        ok = ok and size_ok and sha_ok
    return ok, results


def restore(manifest, parts_dir, workdir):
    """Concatenate the parts in order into one gzip stream, then decompress it.

    The archive is a SINGLE gzip stream split into byte-range parts, so each part
    is not independently decompressible: opening a part as its own gzip member
    fails (and would hide a corrupt join). Concatenate first, stream second.
    """
    workdir = Path(workdir)
    archive = workdir / 'catalogue.db.gz'
    gz_total = 0
    with open(archive, 'wb') as out:
        for part in manifest['parts']:
            with open(Path(parts_dir) / part['name'], 'rb') as raw:
                while True:
                    chunk = raw.read(1024 * 1024)
                    if not chunk:
                        break
                    gz_total += len(chunk)
                    out.write(chunk)
    if isinstance(manifest.get('gzip_bytes'), int) and manifest['gzip_bytes'] != gz_total:
        raise Failure('gzip byte total disagrees with the manifest')

    target = workdir / 'restored.db'
    db_total = 0
    digest = hashlib.sha256()
    try:
        with gzip.open(archive, 'rb') as inflater, open(target, 'wb') as out:
            while True:
                chunk = inflater.read(1024 * 1024)
                if not chunk:
                    break
                db_total += len(chunk)
                digest.update(chunk)
                if db_total > MAX_DB_BYTES:
                    raise Failure('restored database exceeds the size limit')
                out.write(chunk)
    except (gzip.BadGzipFile, EOFError, OSError) as exc:
        raise Failure(f'gzip stream is corrupt: {exc}')

    declared_db = manifest.get('database_bytes')
    if isinstance(declared_db, int) and declared_db != db_total:
        raise Failure(f'restored size {db_total} != manifest database_bytes {declared_db}')
    archive.unlink(missing_ok=True)
    return {'path': str(target), 'database_bytes': db_total, 'gzip_bytes': gz_total,
            'database_sha256': digest.hexdigest()}


def table_names(db):
    return {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}


def counts(db):
    result = {}
    for name in sorted(table_names(db)):
        if name.startswith('sqlite_'):
            continue
        result[name] = db.execute(f'SELECT COUNT(*) FROM "{name}"').fetchone()[0]
    return result


def columns(db, table):
    return {r[1] for r in db.execute(f'PRAGMA table_info("{table}")')}


def integrity(db_path):
    with sqlite3.connect(Path(db_path).as_uri() + '?mode=ro', uri=True) as db:
        integrity = db.execute('PRAGMA integrity_check').fetchone()[0]
        quick = db.execute('PRAGMA quick_check').fetchone()[0]
        violations = [list(r) for r in db.execute('PRAGMA foreign_key_check')]
        user_version = db.execute('PRAGMA user_version').fetchone()[0]
        journal = db.execute('PRAGMA journal_mode').fetchone()[0]
        page_count = db.execute('PRAGMA page_count').fetchone()[0]
        page_size = db.execute('PRAGMA page_size').fetchone()[0]
        reclaimed = db.execute('PRAGMA freelist_count').fetchone()[0]
    return {'integrity_check': integrity, 'quick_check': quick,
            'foreign_key_violations': violations, 'user_version': user_version,
            'journal_mode': journal, 'page_count': page_count,
            'page_size': page_size, 'freelist_count': reclaimed,
            'ok': integrity == 'ok' and quick == 'ok' and not violations}


def tombstone(db, slug):
    found = {}
    names = table_names(db)
    if 'purged_products' in names:
        row = db.execute('SELECT slug, purged_at, clicks FROM purged_products WHERE slug = ?', (slug,)).fetchone()
        if row:
            found['purged_products'] = {'slug': row[0], 'purged_at': row[1], 'clicks': row[2]}
    if 'product_deletions' in names:
        row = db.execute('SELECT slug, deleted_at, deleted_by FROM product_deletions WHERE slug = ?', (slug,)).fetchone()
        if row:
            found['product_deletions'] = {'slug': row[0], 'deleted_at': row[1], 'deleted_by': row[2]}
    return found


def product_images_for(db, product):
    """Every image reference attached to a product, from every table that can hold one."""
    refs = []
    for field in ('primary_image', 'thumbnail'):
        if product.get(field):
            refs.append({'field': field, 'reference': product[field]})
    try:
        gallery = json.loads(product.get('gallery_images') or '[]')
        if isinstance(gallery, list):
            refs += [{'field': f'gallery_images[{i}]', 'reference': str(v)} for i, v in enumerate(gallery)]
    except (TypeError, ValueError):
        refs.append({'field': 'gallery_images', 'reference': 'UNPARSEABLE', 'error': True})
    if 'product_images' in table_names(db):
        rows = db.execute('SELECT id, url, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order',
                          (product['id'],)).fetchall()
        refs += [{'field': 'product_images', 'reference': r[1], 'row_id': r[0]} for r in rows]
    return refs


def asset_index(asset_manifest):
    if not asset_manifest:
        return None
    with open(asset_manifest, encoding='utf-8') as f:
        return set(json.load(f).get('files', {}))


def classify_asset(reference, index):
    ref = (reference or '').strip()
    if not ref:
        return 'empty', ''
    if ref.startswith('data:'):
        return 'inline-data', ''
    parts = urlsplit(ref)
    if parts.scheme in ('http', 'https'):
        return 'remote', parts.path.lstrip('/')
    relative = parts.path.lstrip('/')
    for prefix in ('uploads/images/', 'api/uploads/', 'uploads/', 'images/'):
        if relative.startswith(prefix):
            relative = relative[len(prefix):]
            break
    if index is None:
        return 'unchecked-no-index', relative
    return ('present' if relative in index else 'missing'), relative


def slug_report(db, slug, index):
    row = db.execute('SELECT * FROM products WHERE slug = ?', (slug,)).fetchall()
    record = {'slug': slug, 'rows': len(row), 'tombstones': tombstone(db, slug)}
    if not row:
        record['verdict'] = 'not in products table'
        record['deleted_permanently'] = 'purged_products' in record['tombstones']
        record['deleted_soft'] = 'product_deletions' in record['tombstones']
        return record
    product = dict(row[0])
    if len(row) > 1:
        record['duplicate_ids'] = [r[0] for r in row]
    images = product_images_for(db, product)
    classified = [dict(ref, **{'status': status, 'relative_path': rel})
                  for ref in images for status, rel in [classify_asset(ref['reference'], index)]]
    destinations = {}
    for key, label in (('global_affiliate_url', 'worldwide'), ('india_affiliate_url', 'india'),
                       ('affiliate_url', 'legacy')):
        if key in product:
            url = product.get(key) or ''
            destinations[label] = {'field': key, 'present': bool(url.strip()),
                                   'destination': host_only(url),
                                   'is_suspicious_placeholder': bool(url.strip()) and not url.strip().startswith('http')}
    record.update({
        'id': product.get('id'), 'name': product.get('name'), 'status': product.get('status'),
        'deleted_at': product.get('deleted_at'), 'archived_at': product.get('archived_at'),
        'published_at': product.get('published_at'), 'created_at': product.get('created_at'),
        'updated_at': product.get('updated_at'),
        'currency': product.get('currency'), 'current_price': product.get('current_price'),
        'previous_price': product.get('previous_price'),
        'soft_deleted': bool(product.get('deleted_at')),
        'published': product.get('status') == 'published',
        'brand_id': product.get('brand_id'), 'category_id': product.get('category_id'),
        'subcategory_id': product.get('subcategory_id'),
        'seo_title_present': bool((product.get('seo_title') or '').strip()),
        'canonical_url': host_only(product.get('canonical_url')),
        'destinations': destinations,
        'images': classified,
        'images_missing': [i for i in classified if i['status'] == 'missing'],
        'images_unchecked': [i for i in classified if i['status'] == 'unchecked-no-index'],
        'related': {t: db.execute(f'SELECT COUNT(*) FROM "{t}" WHERE product_id = ?', (product['id'],)).fetchone()[0]
                    for t in ('product_images', 'affiliate_links', 'collection_products')
                    if t in table_names(db)},
        'supplier_signals': db.execute('SELECT COUNT(*) FROM supplier_signals WHERE product_id = ?',
                                       (product['id'],)).fetchone()[0]
        if 'supplier_signals' in table_names(db) else None,
    })
    for field in SECRET_FIELDS:
        record.pop(field, None)
    record['verdict'] = ('present, soft-deleted' if record['soft_deleted']
                         else f'present, status={record["status"]}')
    return record


def media_inventory(db, index):
    names = table_names(db)
    references = []
    if 'media' in names:
        for row in db.execute('SELECT id, filename, url, mime_type, file_size FROM media'):
            references.append({'source': 'media', 'record_id': row[0], 'field': 'url',
                               'reference': row[2], 'mime_type': row[3], 'file_size': row[4]})
    if 'products' in names:
        for row in db.execute("SELECT id, primary_image, thumbnail, gallery_images FROM products"):
            for field in ('primary_image', 'thumbnail'):
                if row[{'primary_image': 1, 'thumbnail': 2}[field]]:
                    references.append({'source': 'products', 'record_id': row[0], 'field': field,
                                       'reference': row[{'primary_image': 1, 'thumbnail': 2}[field]]})
            try:
                for i, ref in enumerate(json.loads(row[3] or '[]')):
                    references.append({'source': 'products', 'record_id': row[0],
                                       'field': f'gallery_images[{i}]', 'reference': str(ref)})
            except (TypeError, ValueError):
                pass
    for table, field in (('categories', 'image'), ('brands', 'logo')):
        if table in names:
            for row in db.execute(f'SELECT id, {field} FROM "{table}" WHERE {field} IS NOT NULL AND {field} != ""'):
                references.append({'source': table, 'record_id': row[0], 'field': field, 'reference': row[1]})
    by_status, missing = {}, []
    for ref in references:
        status, relative = classify_asset(ref['reference'], index)
        ref['status'], ref['relative_path'] = status, relative
        ref['reference'] = host_only(ref['reference']) or ref['reference']
        by_status[status] = by_status.get(status, 0) + 1
        if status == 'missing':
            missing.append(ref)
    return {'total_references': len(references), 'by_status': by_status,
            'media_rows': len([r for r in references if r['source'] == 'media']),
            'missing': missing,
            'distinct_missing_paths': sorted({m['relative_path'] for m in missing})}


def public_comparison(db, observation_path):
    with open(observation_path, encoding='utf-8') as f:
        observation = json.load(f)
    public = {p['slug'] for p in observation.get('products', []) if p.get('slug')}
    restored = {r[0] for r in db.execute(
        "SELECT slug FROM products WHERE status = 'published' AND (deleted_at IS NULL OR deleted_at = '')")}
    non_public = {}
    for slug in sorted(restored - public):
        row = db.execute('SELECT status, deleted_at FROM products WHERE slug = ?', (slug,)).fetchone()
        non_public[slug] = {'status': row[0] if row else None, 'deleted_at': row[1] if row else None}
    return {'observed_at': observation.get('captured_at'),
            'restored_published': len(restored), 'public_published': len(public),
            'published_but_not_public': non_public,
            'public_but_not_published_in_restore': sorted(public - restored),
            'agree': not non_public and not (public - restored)}


def markdown(report):
    lines = ['# Backup restoration and preservation verification', '',
             f"Generated {report['generated_at']}. Inputs were files only; production was not contacted, "
             'modified or restored into.', '', '## Result', '',
             f"**{report['verdict']}**", '', '## Checks', '',
             '| Check | Result |', '| --- | --- |']
    for name, value in report['checks'].items():
        lines.append(f'| {name} | {value} |')
    lines += ['', '## Restore', '',
              f"- database bytes: {report['restore']['database_bytes']:,}",
              f"- gzip bytes: {report['restore']['gzip_bytes']:,}",
              f"- sha256 of restored database: `{report['restore']['database_sha256']}`"]
    if report.get('counts'):
        lines += ['', '## Counts (restored vs manifest)', '', '| Table | Restored | Manifest | Match |', '| --- | --- | --- | --- |']
        for table, entry in sorted(report['counts'].items()):
            lines.append(f"| {table} | {entry['restored']} | {entry['manifest']} | "
                         f"{'yes' if entry['match'] else 'NO'} |")
    ken = report.get('kenhao')
    if ken:
        lines += ['', '## Kenhao investigation', '']
        for key in ('verdict', 'deleted_at', 'archived_at', 'published', 'soft_deleted', 'images_missing',
                    'destinations', 'tombstones'):
            lines.append(f"- {key}: `{json.dumps(ken.get(key), ensure_ascii=False)}`")
    lines += ['', '## Historical products', '', '| Slug | Verdict | Tombstone |', '| --- | --- | --- |']
    for entry in report.get('historical', []):
        lines.append(f"| `{entry['slug']}` | {entry['verdict']} | "
                     f"{', '.join(entry['tombstones']) or '—'} |")
    if report.get('media'):
        lines += ['', '## Media', '', f"- references: {report['media']['total_references']}",
                  f"- by status: `{json.dumps(report['media']['by_status'])}`",
                  f"- missing: {len(report['media']['missing'])} "
                  f"({len(report['media']['distinct_missing_paths'])} distinct paths)"]
    if report.get('public_comparison'):
        pc = report['public_comparison']
        lines += ['', '## Comparison with the public catalogue', '',
                  f"- restored published: {pc['restored_published']}",
                  f"- public observed: {pc['public_published']}",
                  f"- published but not public: {len(pc['published_but_not_public'])}",
                  f"- public but not published in restore: {len(pc['public_but_not_published_in_restore'])}"]
    if report.get('failures'):
        lines += ['', '## Failures', ''] + [f'- {f}' for f in report['failures']]
    return '\n'.join(lines) + '\n'


def run(parts_dir, manifest_path, output, asset_manifest=None, observation=None,
        history_path=HISTORY, keep_restore=False):
    output = external(output, 'output directory')
    report = {'generated_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
              'inputs': {'parts': str(Path(parts_dir).resolve()), 'manifest': str(Path(manifest_path).name),
                         'asset_manifest': bool(asset_manifest), 'public_observation': bool(observation)},
              'failures': [], 'checks': {}}
    manifest = load_manifest(manifest_path)
    report['manifest'] = {k: v for k, v in manifest.items() if k != '_prefix'}
    report['checks']['manifest_valid'] = f"format 1, {len(manifest['parts'])} part(s), prefix `{manifest['_prefix']}`"

    ok, part_results = verify_parts(manifest, parts_dir)
    report['parts'] = part_results
    report['checks']['part_hashes'] = 'match' if ok else 'MISMATCH'
    if not ok:
        report['failures'].append('one or more parts are missing or fail their SHA-256')
        report['verdict'] = 'FAIL — archive integrity'
        return report

    workdir = external(tempfile.mkdtemp(prefix='alaya-restore-'), 'restore directory')
    try:
        restored = restore(manifest, parts_dir, workdir)
        report['restore'] = restored
        report['checks']['gzip'] = 'streamed and decompressed'
        db_path = restored['path']
        db_integrity = integrity(db_path)
        report['integrity'] = db_integrity
        report['checks']['sqlite_integrity'] = 'ok' if db_integrity['ok'] else 'FAILED'
        if not db_integrity['ok']:
            report['failures'].append('SQLite integrity/foreign-key check failed')

        with sqlite3.connect(Path(db_path).as_uri() + '?mode=ro', uri=True) as db:
            db.row_factory = sqlite3.Row
            actual = counts(db)
            declared = manifest.get('counts') or {}
            report['counts'] = {t: {'restored': actual.get(t, 0), 'manifest': declared.get(t, 0),
                                    'match': actual.get(t, 0) == declared.get(t, 0)}
                                for t in sorted(set(actual) | set(declared))}
            mismatched = [t for t, e in report['counts'].items() if not e['match']]
            report['checks']['record_counts'] = ('all match manifest' if not mismatched
                                                 else f"{len(mismatched)} differ")
            if mismatched:
                report['failures'].append(f'counts differ from manifest: {", ".join(mismatched)}')
            if isinstance(manifest.get('schema_version'), int):
                report['checks']['schema_version'] = (
                    'matches' if manifest['schema_version'] == db_integrity['user_version']
                    else f"manifest {manifest['schema_version']} vs restored {db_integrity['user_version']}")

            index = asset_index(asset_manifest)
            history = None
            if Path(history_path).is_file():
                with open(history_path, encoding='utf-8') as handle:
                    history = json.load(handle)
            if history:
                report['historical'] = [slug_report(db, slug, index) for slug in history.get('slugs', [])]
                kenhao = slug_report(db, KENHAO, index)
                kenhao['note'] = ('Historical baseline captured 2026-11-27 from the public product API; '
                                  'the authorized cleanup on the same day purged 20 dummy rows and kept Kenhao.')
                report['kenhao'] = kenhao
                hard_missing = [h['slug'] for h in report['historical']
                                if h['slug'] != KENHAO and 'id' not in h and not h['tombstones']]
                report['historical_summary'] = {
                    'total': len(report['historical']),
                    'present': sum(1 for h in report['historical'] if 'id' in h),
                    'absent_with_tombstone': sum(1 for h in report['historical'] if 'id' not in h and h['tombstones']),
                    'absent_without_tombstone': hard_missing,
                    'present_not_published': [h['slug'] for h in report['historical']
                                              if 'id' in h and not h['published']],
                    'kenhao_present': 'id' in kenhao,
                    'kenhao_published': bool(kenhao.get('published')),
                }
            report['media'] = media_inventory(db, index)
            report['checks']['media_references'] = (
                f"{report['media']['total_references']} references, "
                f"{report['media']['by_status'].get('missing', 0)} missing"
                + ('' if index else ' (no asset manifest supplied: presence not checked)'))
            if observation:
                report['public_comparison'] = public_comparison(db, observation)
                report['checks']['public_catalogue'] = (
                    'agrees' if report['public_comparison']['agree'] else 'DIFFERS')
                if not report['public_comparison']['agree']:
                    report['failures'].append('restored published rows differ from the public catalogue')
        report['verdict'] = ('PASS — archive verified and restored; record-level comparison completed'
                            if not report['failures'] else 'FAIL — see failures')
    finally:
        if keep_restore:
            report['restore']['retained_at'] = str(workdir)
        else:
            shutil.rmtree(workdir, ignore_errors=True)

    output.mkdir(mode=0o700, exist_ok=False)
    with open(output / 'report.json', 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
        f.write('\n')
    with open(output / 'report.md', 'w', encoding='utf-8') as f:
        f.write(markdown(report))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('parts_dir', help='directory containing the downloaded parts + manifest.json')
    parser.add_argument('output', help='new report directory outside this checkout')
    parser.add_argument('--manifest', help='manifest path (default: <parts_dir>/manifest.json)')
    parser.add_argument('--asset-manifest', help='manifest.json from scripts/export-assets.py')
    parser.add_argument('--public-observation', help='public-observation JSON to compare against')
    parser.add_argument('--history', default=str(HISTORY))
    parser.add_argument('--keep-restore', action='store_true', help='retain the isolated restore for inspection')
    args = parser.parse_args()
    manifest = args.manifest or str(Path(args.parts_dir) / 'manifest.json')
    report = run(args.parts_dir, manifest, args.output, args.asset_manifest, args.public_observation,
                 args.history, args.keep_restore)
    print(markdown(report))
    return 0 if report['verdict'].startswith('PASS') else 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, json.JSONDecodeError, Failure, sqlite3.Error) as exc:
        print(f'Backup verification failed: {exc}', file=sys.stderr)
        sys.exit(2)
