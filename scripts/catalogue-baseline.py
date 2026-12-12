#!/usr/bin/env python3
"""Read-only catalogue baseline and asset reconciliation for a private SQLite copy.

Produces a human-readable, auditable record baseline (IDs, taxonomy hierarchy,
prices, retailers, destination URLs with query strings stripped, image paths and
SEO fields) plus an asset-reference report. It opens the database read-only and
writes only to a new directory outside this checkout.

Nothing here runs against production: pass a consistent, authorized offline copy.
Do not commit its output; it contains commercial records and record IDs.
"""
import argparse
import csv
import hashlib
import json
import os
import sqlite3
import sys
from pathlib import Path
from urllib.parse import urlsplit

REPOSITORY = Path(__file__).resolve().parents[1]

PRODUCT_COLUMNS = (
    'id', 'name', 'slug', 'brand_id', 'category_id', 'subcategory_id', 'sku',
    'status', 'current_price', 'previous_price', 'currency', 'price_updated_at',
    'primary_image', 'thumbnail', 'image_alt', 'short_description', 'full_description',
    'gallery_images', 'specifications',
    'global_affiliate_url', 'global_affiliate_network', 'global_store_label', 'global_active',
    'india_affiliate_url', 'india_affiliate_network', 'india_store_label', 'india_active',
    'affiliate_url', 'marketplace', 'affiliate_network',
    'additional_retailers', 'seo_title', 'seo_description', 'canonical_url',
    'focus_keyword', 'schema_type', 'is_featured', 'is_trending', 'is_editors_pick',
    'created_at', 'updated_at', 'published_at', 'deleted_at',
)
CATEGORY_COLUMNS = (
    'id', 'name', 'slug', 'parent_id', 'description', 'image', 'sort_order',
    'is_featured', 'show_in_nav', 'seo_title', 'seo_description', 'created_at', 'updated_at',
)
BRAND_COLUMNS = (
    'id', 'name', 'slug', 'logo', 'description', 'website_url', 'is_featured',
    'seo_title', 'seo_description', 'created_at', 'updated_at',
)
IMAGE_COLUMNS = ('id', 'product_id', 'url', 'alt_text', 'caption', 'sort_order', 'created_at')
MEDIA_COLUMNS = ('id', 'filename', 'original_name', 'mime_type', 'file_size', 'width',
                 'height', 'alt_text', 'url', 'thumbnail_url', 'created_at')
LINK_COLUMNS = ('id', 'product_id', 'slug', 'destination_url', 'destination_type', 'marketplace',
                'affiliate_network', 'is_active', 'created_at', 'updated_at')
SEO_COLUMNS = ('id', 'page_type', 'page_id', 'seo_title', 'meta_description', 'canonical_url',
               'og_title', 'og_image', 'robots', 'schema_type')

TABLES = {
    'products': PRODUCT_COLUMNS, 'categories': CATEGORY_COLUMNS, 'brands': BRAND_COLUMNS,
    'product_images': IMAGE_COLUMNS, 'media': MEDIA_COLUMNS,
    'affiliate_links': LINK_COLUMNS, 'seo_metadata': SEO_COLUMNS,
}


def external_dir(destination):
    target = Path(destination).resolve()
    if target == REPOSITORY or REPOSITORY in target.parents:
        raise ValueError('Output must be outside the application working directory')
    return target


def connect(path):
    return sqlite3.connect(Path(path).resolve(strict=True).as_uri() + '?mode=ro', uri=True)


def rows(db, table, columns):
    present = {r[1] for r in db.execute(f'PRAGMA table_info("{table}")')}
    if not present:
        return None, []
    usable = [c for c in columns if c in present]
    db.row_factory = sqlite3.Row
    data = [dict(r) for r in db.execute(f'SELECT {", ".join(usable)} FROM "{table}"')]
    return usable, data


def destination_url(url):
    """Keep origin and path; drop query/fragment so affiliate parameters never leak."""
    if not url or not isinstance(url, str):
        return '', False
    parts = urlsplit(url.strip())
    if not parts.scheme and not parts.netloc:
        return url.split('#')[0].split('?')[0], '?' in url
    return f'{parts.scheme}://{parts.netloc}{parts.path}', bool(parts.query or parts.fragment)


def category_paths(categories):
    by_id = {c['id']: c for c in categories}
    result = {}
    for key in by_id:
        names, seen, current = [], set(), key
        while current and current in by_id and current not in seen:
            seen.add(current)
            names.append(by_id[current]['name'])
            current = by_id[current].get('parent_id')
        result[key] = ' > '.join(reversed(names))
    return result


def json_list(value):
    try:
        parsed = json.loads(value or '[]')
        return [str(v) for v in parsed] if isinstance(parsed, list) else []
    except (TypeError, ValueError):
        return []


def asset_references(products, categories, brands, images, media):
    """Yield (source, record_id, field, reference)."""
    for p in products:
        if p.get('primary_image'):
            yield 'products', p['id'], 'primary_image', p['primary_image']
        if p.get('thumbnail'):
            yield 'products', p['id'], 'thumbnail', p['thumbnail']
    for p in products:
        for n, ref in enumerate(json_list(p.get('gallery_images'))):
            yield 'products', p['id'], f'gallery_images[{n}]', ref
    for c in categories:
        if c.get('image'):
            yield 'categories', c['id'], 'image', c['image']
    for b in brands:
        if b.get('logo'):
            yield 'brands', b['id'], 'logo', b['logo']
    for i in images:
        if i.get('url'):
            yield 'product_images', i['id'], 'url', i['url']
    for m in media:
        for field in ('url', 'thumbnail_url'):
            if m.get(field):
                yield 'media', m['id'], field, m[field]


def classify(reference, asset_root, asset_index):
    ref = (reference or '').strip()
    if not ref:
        return 'empty', ''
    if ref.startswith('data:'):
        return 'inline-data', ''
    parts = urlsplit(ref)
    if parts.scheme in ('http', 'https'):
        return 'remote', parts.path.lstrip('/')
    relative = parts.path.lstrip('/')
    # Production serves uploaded assets under /api/uploads/<file>; older rows use
    # /uploads/images/<file> or /images/<file>. Compare against the store's root.
    for prefix in ('uploads/images/', '/uploads/images/', 'api/uploads/', 'uploads/', 'images/'):
        if relative.startswith(prefix):
            relative = relative[len(prefix):]
            break
    if asset_root is None:
        return 'unchecked-no-index', relative
    return ('present' if relative in asset_index else 'missing'), relative


def write_csv(directory, name, columns, records):
    with open(directory / name, 'w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(columns), extrasaction='ignore')
        writer.writeheader()
        for record in records:
            writer.writerow(record)


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()


def build(database, destination, asset_manifest=None):
    destination = external_dir(destination)
    asset_index = None
    if asset_manifest:
        with open(asset_manifest, encoding='utf-8') as f:
            asset_index = set(json.load(f)['files'])
    destination.mkdir(mode=0o700)  # exclusive: never merge into an existing export
    summary = {'database_sha256': sha256(database), 'asset_manifest': str(asset_manifest or ''),
               'tables': {}, 'assets': {}}
    with connect(database) as db:
        loaded = {}
        for table, columns in TABLES.items():
            usable, data = rows(db, table, columns)
            loaded[table] = data
            summary['tables'][table] = {'rows': len(data), 'columns': usable,
                                        'missing_table': usable is None}
    products, categories, brands = loaded['products'], loaded['categories'], loaded['brands']
    references, counts = [], {}
    for source, record_id, field, ref in asset_references(
            products, categories, brands, loaded['product_images'], loaded['media']):
        status, relative = classify(ref, asset_manifest, asset_index)
        counts[status] = counts.get(status, 0) + 1
        # Never copy affiliate query strings into the report.
        shown = destination_url(ref)[0] if status == 'remote' else ref
        references.append({'source': source, 'record_id': record_id, 'field': field,
                           'reference': shown, 'status': status, 'relative_path': relative})
    paths = category_paths(categories)
    brand_names = {b['id']: b['name'] for b in brands}
    for p in products:
        p['brand_name'] = brand_names.get(p.get('brand_id'), '')
        p['category_path'] = paths.get(p.get('category_id'), '')
        p['subcategory_path'] = paths.get(p.get('subcategory_id'), '')
        p['global_destination'] = destination_url(p.get('global_affiliate_url'))[0]
        p['india_destination'] = destination_url(p.get('india_affiliate_url'))[0]
        p['legacy_destination'] = destination_url(p.get('affiliate_url'))[0]
        p['gallery_image_count'] = len(json_list(p.get('gallery_images')))
        try:
            specifications = json.loads(p.get('specifications') or '{}')
        except (TypeError, ValueError):
            specifications = {}
        p['specification_keys'] = len(specifications) if isinstance(specifications, (dict, list)) else 0
        p.pop('global_affiliate_url', None); p.pop('india_affiliate_url', None)
        p.pop('affiliate_url', None); p.pop('specifications', None)
        p.pop('gallery_images', None)
    for c in categories:
        c['hierarchy_path'] = paths.get(c['id'], '')
    for link in loaded['affiliate_links']:
        link['destination'] = destination_url(link.get('destination_url'))[0]
        link.pop('destination_url', None)
    write_csv(destination, 'products.csv', tuple(PRODUCT_COLUMNS) + (
        'brand_name', 'category_path', 'subcategory_path', 'global_destination',
        'india_destination', 'legacy_destination', 'gallery_image_count', 'specification_keys'), products)
    write_csv(destination, 'categories.csv', tuple(CATEGORY_COLUMNS) + ('hierarchy_path',), categories)
    write_csv(destination, 'brands.csv', BRAND_COLUMNS, brands)
    write_csv(destination, 'product_images.csv', IMAGE_COLUMNS, loaded['product_images'])
    write_csv(destination, 'media.csv', MEDIA_COLUMNS, loaded['media'])
    write_csv(destination, 'affiliate_links.csv', tuple(LINK_COLUMNS) + ('destination',), loaded['affiliate_links'])
    write_csv(destination, 'seo_metadata.csv', SEO_COLUMNS, loaded['seo_metadata'])

    write_csv(destination, 'asset-references.csv',
              ('source', 'record_id', 'field', 'reference', 'status', 'relative_path'), references)
    summary['assets'] = {'by_status': counts,
                         'missing': [r for r in references if r['status'] == 'missing']}
    summary['products_by_status'] = {}
    for p in products:
        key = p.get('status') or '(unset)'
        summary['products_by_status'][key] = summary['products_by_status'].get(key, 0) + 1
    summary['files'] = {name: sha256(destination / name) for name in sorted(
        p.name for p in destination.iterdir() if p.suffix == '.csv')}
    with open(destination / 'baseline-summary.json', 'w', encoding='utf-8') as f:
        json.dump(summary, f, indent=2, ensure_ascii=False)
        f.write('\n')
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database')
    parser.add_argument('destination')
    parser.add_argument('--asset-manifest', help='manifest.json written by scripts/export-assets.py')
    args = parser.parse_args()
    summary = build(args.database, args.destination, args.asset_manifest)
    print(json.dumps({'products': summary['tables']['products']['rows'],
                      'categories': summary['tables']['categories']['rows'],
                      'assets': summary['assets']['by_status'],
                      'missing_assets': len(summary['assets']['missing'])}, indent=2))
    print('Baseline written. Keep it private; it contains commercial records and IDs.')


if __name__ == '__main__':
    try:
        main()
    except (OSError, sqlite3.Error, ValueError, KeyError, json.JSONDecodeError) as exc:
        print(f'Baseline failed: {exc}', file=sys.stderr)
        sys.exit(1)
