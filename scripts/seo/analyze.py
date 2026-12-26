#!/usr/bin/env python3
"""Summarize one bounded crawl artifact; never request any URLs."""
import collections, csv, json, sys
from pathlib import Path

root = Path(sys.argv[1])
summary = json.loads((root / 'summary.json').read_text(encoding='utf-8'))
with (root / 'pages.csv').open(encoding='utf-8', newline='') as f:
    pages = list(csv.DictReader(f))
html = [r for r in pages if r['status'] == '200' and 'text/html' in r['content_type'].lower()]
sitemap = [r for r in pages if r['in_sitemap'].lower() == 'true']

def flag(r, key):
    return 'noindex' in (r.get(key) or '').lower()

def num(r, key):
    try: return int(r.get(key) or 0)
    except ValueError: return 0

indexable = [r for r in html if not (flag(r, 'robots') or flag(r, 'x_robots'))]
titles = collections.Counter(r['title'].casefold() for r in html if r['title'])
indexable_titles = collections.Counter(r['title'].casefold() for r in indexable if r['title'])

def chain(r):
    try: return json.loads(r['redirect_chain'] or '[]')
    except (ValueError, TypeError): return []
checks = {
    'missing_title': lambda r: not r['title'],
    'missing_description': lambda r: not r['description'],
    'missing_canonical': lambda r: not r['canonical'],
    'multiple_canonical': lambda r: ' | ' in r['canonical'],
    'missing_h1': lambda r: num(r, 'h1_count') == 0,
    'multiple_h1': lambda r: num(r, 'h1_count') > 1,
    'duplicate_title_pages': lambda r: bool(r['title']) and titles[r['title'].casefold()] > 1,
    'ld_json_errors': lambda r: bool(r['ld_errors']),
    'replacement_in_text': lambda r: num(r, 'replacement_chars') > 0,
    'replacement_in_title': lambda r: num(r, 'title_replacement_chars') > 0,
    'missing_alt_image_pages': lambda r: num(r, 'images_missing_alt') > 0,
    'noindex': lambda r: flag(r, 'robots') or flag(r, 'x_robots'),
}
findings = {name: {'count': sum(bool(fn(r)) for r in html), 'examples': [r['url'] for r in html if fn(r)][:3]} for name, fn in checks.items()}
findings['sitemap_non_200'] = {'count': sum(r['status'] != '200' for r in sitemap), 'examples': [r['url'] for r in sitemap if r['status'] != '200'][:3]}
findings['sitemap_noindex'] = {'count': sum(flag(r, 'robots') or flag(r, 'x_robots') for r in sitemap), 'examples': [r['url'] for r in sitemap if flag(r, 'robots') or flag(r, 'x_robots')][:3]}
# A sitemap is a canonical signal; report contradictions instead of silently
# treating an external/duplicate canonical destination as an indexable URL.
mismatches = [r for r in sitemap if r['status'] == '200' and r['canonical']
              and r['canonical'].rstrip('/') != r['url'].rstrip('/')]
findings['sitemap_canonical_mismatch'] = {
    'count': len(mismatches),
    'examples': [r['url'] for r in mismatches][:3],
}

detail = {
    'indexable_200': len(indexable),
    'indexable_duplicate_title_pages': sum(bool(r['title']) and indexable_titles[r['title'].casefold()] > 1 for r in indexable),
    'redirected_attempts': sum(len(chain(r)) > 1 for r in pages),
    'redirected_sitemap_attempts': sum(len(chain(r)) > 1 for r in sitemap),
    'non_200': [{'url': r['url'], 'status': r['status'], 'final_url': r['final_url']} for r in pages if r['status'] != '200'][:10],
    'missing_description_urls': [r['url'] for r in html if not r['description']][:20],
    'sitemap_indexable_missing_description': [r['url'] for r in sitemap if r['status'] == '200' and not r['description'] and not (flag(r, 'robots') or flag(r, 'x_robots'))][:20],
}
result = {'crawl': summary, 'html_200': len(html), 'sitemap_urls_attempted': len(sitemap), 'findings': findings,
          'notes': 'Counts are per attempted URL, not unique final page. Redirects, query exclusions, incomplete crawl, shared navigation and imperfect HTML parsing limit interpretation. Examples require manual verification.'}
text = json.dumps(result, ensure_ascii=True, separators=(',', ':'))
# GitHub workflow command escaping; page-derived strings must not become commands.
escaped = text.replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A')
print('::notice title=SEO crawl summary::' + escaped)

print('::notice title=SEO crawl additional details::' + json.dumps(detail, ensure_ascii=True, separators=(',', ':')).replace('%', '%25').replace('\r', '%0D').replace('\n', '%0A'))
