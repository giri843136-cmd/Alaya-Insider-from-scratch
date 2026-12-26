"""Bounded read-only sitemap traversal shared by public SEO/preservation audits."""
import re
import urllib.parse
from collections import deque
from defusedxml.ElementTree import fromstring

# Google's published limit is 50 MB uncompressed per sitemap. The HTML page
# cap is deliberately smaller; using that 5 MB cap for maps lost entire shards.
SITEMAP_MAX_BYTES = 50 * 1024 * 1024
MAX_SITEMAPS = 30
SHARD_PATH = re.compile(r'^/sitemap(?:-[1-9][0-9]*\.xml|/[1-9][0-9]*\.xml|\.xml)$')
NS = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9'}


def local_sitemap(url, base):
    try:
        target, origin = urllib.parse.urlsplit(url), urllib.parse.urlsplit(base)
        return (target.scheme, target.netloc) == (origin.scheme, origin.netloc) and not (
            target.query or target.fragment
        ) and bool(SHARD_PATH.fullmatch(target.path))
    except ValueError:
        return False


def read_sitemaps(base, fetch):
    """fetch(url, limit) -> (HTTP status, headers, bytes, exceeds_limit).

    Return entries, attempted URLs, errors. Never fetch a child map on another
    host, another route, or through a redirect. A partial map is an error, not
    zero catalogue entries.
    """
    queued = deque([base + '/sitemap.xml'])
    seen = set()
    entries = {}
    errors = []
    while queued and len(seen) < MAX_SITEMAPS:
        url = queued.popleft()
        if url in seen:
            continue
        seen.add(url)
        try:
            status, _, body, large = fetch(url, SITEMAP_MAX_BYTES)
            if status != 200 or large:
                raise ValueError(f'HTTP {status} or oversized')
            root = fromstring(body)
            if root.tag == '{' + NS['s'] + '}sitemapindex':
                for item in root.findall('s:sitemap', NS):
                    target = item.findtext('s:loc', default='', namespaces=NS).strip()
                    if not local_sitemap(target, base):
                        raise ValueError(f'non-local/unsupported sitemap location: {target}')
                    queued.append(target)
            elif root.tag == '{' + NS['s'] + '}urlset':
                for item in root.findall('s:url', NS):
                    loc = item.findtext('s:loc', default='', namespaces=NS).strip()
                    if loc:
                        entries[loc] = {
                            'url': loc,
                            'lastmod': item.findtext('s:lastmod', default='', namespaces=NS),
                        }
            else:
                raise ValueError('unexpected sitemap root element')
        except Exception as exc:
            errors.append({'url': url, 'error': str(exc)})
    if queued:
        errors.append({'url': base + '/sitemap.xml', 'error': 'sitemap count exceeded bounded traversal'})
    return list(entries.values()), seen, errors
