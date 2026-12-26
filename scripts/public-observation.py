#!/usr/bin/env python3
"""Capture the publicly observable production catalogue, read-only, with provenance.

This reads only public GET endpoints (`/api/products`, `/sitemap.xml`). It never
authenticates, never posts, and never follows a retailer or affiliate URL — doing
so would register clicks and could leak data. It produces an independent,
off-host observation of what production currently exposes: published slugs, URLs
in the sitemap, taxonomy pages, brands, counts, public image paths and timestamps.

It is an OBSERVATION, not a database backup: prices, retailer links, private
fields and unpublished rows are not public. It proves presence/absence of public
records only, and does not replace row-level comparison of an authorized snapshot.
"""
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
import urllib.error
import urllib.request

# Share the bounded, defusedxml parser with the SEO audit. Unlike a simple
# urlset parser, this follows the complete sitemap index for a large catalogue.
from seo.sitemap_reader import read_sitemaps


REPOSITORY = Path(__file__).resolve().parents[1]
ORIGIN = 'https://alayainsider.com'
UA = 'alaya-preservation-observation/1 (+read-only)'


def get(path, timeout=30):
    request = urllib.request.Request(ORIGIN + path, headers={'User-Agent': UA})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.status, response.read().decode('utf-8', 'replace')


def products(page_size=100):
    rows, page = [], 1
    while True:
        status, body = get(f'/api/products?limit={page_size}&page={page}')
        if status != 200:
            raise ValueError(f'/api/products answered {status}')
        payload = json.loads(body)
        batch = payload.get('products') or []
        rows.extend(batch)
        total_pages = (payload.get('pagination') or {}).get('totalPages') or 1
        if page >= total_pages or not batch:
            break
        page += 1
    return rows


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def get_sitemap(url, limit):
    opener = urllib.request.build_opener(NoRedirect)
    request = urllib.request.Request(url, headers={'User-Agent': UA})
    try:
        response = opener.open(request, timeout=30)
    except urllib.error.HTTPError as exc:
        response = exc
    with response:
        body = response.read(limit + 1)
        return response.status, dict(response.headers.items()), body, len(body) > limit


def sitemap():
    entries, _, errors = read_sitemaps(ORIGIN, get_sitemap)
    if errors:
        raise ValueError(f'Incomplete sitemap observation: {errors}')
    return entries


def summarise(observed_products, sitemap_entries):
    product_slugs = sorted({p.get('slug') for p in observed_products if p.get('slug')})
    sitemap_products = sorted({e['url'].rsplit('/product/', 1)[1] for e in sitemap_entries
                               if '/product/' in e['url']})
    categories = sorted({e['url'].split(ORIGIN + '/category/', 1)[1] for e in sitemap_entries
                         if '/category/' in e['url']})
    brands = sorted({e['url'].split(ORIGIN + '/brand/', 1)[1] for e in sitemap_entries
                     if '/brand/' in e['url']})
    return {
        'captured_at': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'origin': ORIGIN,
        'observed_product_count': len(product_slugs),
        'sitemap_product_count': len(sitemap_products),
        'sitemap_category_urls': categories,
        'sitemap_brand_urls': brands,
        'sitemap_journal_urls': [e['url'] for e in sitemap_entries if '/journal/' in e['url']],
        'products_in_sitemap_not_observed_in_api': sorted(set(sitemap_products) - set(product_slugs)),
        'products_observed_in_api_not_in_sitemap': sorted(set(product_slugs) - set(sitemap_products)),
        'products': [{'slug': p.get('slug'), 'name': p.get('name'),
                      'brand_name': p.get('brand_name'),
                      'category_name': p.get('category_name'),
                      'subcategory_name': p.get('subcategory_name'),
                      'primary_image': p.get('primary_image'),
                      'has_public_amazon_in_url': bool(p.get('amazon_in_url')),
                      'has_public_amazon_us_url': bool(p.get('amazon_us_url')),
                      'has_seo_title': bool(p.get('seo_title')),
                      'has_image_alt': bool(p.get('image_alt')),
                      'published_at': p.get('published_at')}
                     for p in sorted(observed_products, key=lambda r: r.get('slug') or '')],
        'limits': ['public allow-list only: no prices, currencies, retailer names, '
                   'affiliate destinations or private fields',
                   'unpublished and soft-deleted rows are invisible here',
                   'absence of a public field does not prove the column is empty in the database; '
                   'the allow-list may simply omit it',
                   'the sitemap is regenerated by the app and is not a record export'],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', help='new directory outside this checkout')
    args = parser.parse_args()
    destination = Path(args.destination).resolve()
    if destination == REPOSITORY or REPOSITORY in destination.parents:
        raise ValueError('Destination must be outside the application working directory')
    destination.mkdir(mode=0o700)  # exclusive: never merge into an existing capture
    observed = products()
    entries = sitemap()
    report = summarise(observed, entries)
    report['public_product_objects'] = observed
    report['sitemap'] = entries
    with open(destination / 'public-observation.json', 'w', encoding='utf-8') as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
        f.write('\n')
    print(json.dumps({k: report[k] for k in (
        'captured_at', 'observed_product_count', 'sitemap_product_count',
        'products_in_sitemap_not_observed_in_api', 'products_observed_in_api_not_in_sitemap')}, indent=2))
    print(f'Written to {destination / "public-observation.json"}; contains public data only.')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, KeyError, json.JSONDecodeError, urllib.error.URLError) as exc:
        print(f'Public observation failed: {exc}', file=sys.stderr)
        sys.exit(2)
