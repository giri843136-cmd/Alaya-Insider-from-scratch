"""Regression fixtures for the large catalogue's sitemap observation."""
import unittest
from crawl import seed_queue
from sitemap_reader import read_sitemaps, SITEMAP_MAX_BYTES

BASE = 'https://alayainsider.com'
NS = 'http://www.sitemaps.org/schemas/sitemap/0.9'


def index(*urls):
    return ('<sitemapindex xmlns="' + NS + '">' + ''.join(
        '<sitemap><loc>' + url + '</loc></sitemap>' for url in urls
    ) + '</sitemapindex>').encode()


def urlset(urls):
    return ('<urlset xmlns="' + NS + '">' + ''.join(
        '<url><loc>' + url + '</loc><lastmod>2026-12-25</lastmod></url>' for url in urls
    ) + '</urlset>').encode()


class SitemapReaderTests(unittest.TestCase):
    def test_large_root_and_legacy_shards_get_full_separate_budget(self):
        first, second = BASE + '/sitemap-1.xml', BASE + '/sitemap/2.xml'
        # Approximate the live 10 MB shard; this failed the old 5 MB reader.
        urls = [BASE + '/product/' + 'a' * 100 + str(n) for n in range(45_000)]
        bodies = {BASE + '/sitemap.xml': index(first, second),
                  first: urlset(urls), second: urlset([BASE + '/journal/article', urls[0]])}
        self.assertGreater(len(bodies[first]), 5_000_000)
        seen_limits = []

        def fetch(url, limit):
            seen_limits.append(limit)
            body = bodies[url]
            return 200, {}, body[:limit + 1], len(body) > limit

        entries, seen, errors = read_sitemaps(BASE, fetch)
        self.assertEqual(errors, [])
        self.assertEqual(len(seen), 3)
        self.assertEqual(len(entries), 45_001)
        self.assertTrue(all(limit == SITEMAP_MAX_BYTES for limit in seen_limits))
        self.assertEqual(entries[0]['lastmod'], '2026-12-25')

    def test_untrusted_child_map_is_not_fetched(self):
        called = []
        def fetch(url, limit):
            called.append(url)
            return 200, {}, index('https://wrong.example/sitemap-1.xml'), False
        entries, _, errors = read_sitemaps(BASE, fetch)
        self.assertFalse(entries)
        self.assertTrue(errors)
        self.assertEqual(called, [BASE + '/sitemap.xml'])

    def test_oversized_map_is_explicitly_incomplete(self):
        entries, _, errors = read_sitemaps(BASE, lambda url, limit: (200, {}, b'', True))
        self.assertFalse(entries)
        self.assertTrue(errors)

    def test_product_page_family_gets_sampled_despite_large_brand_inventory(self):
        seeds = {BASE + '/brand/' + str(n) for n in range(1400)}
        seeds.update({BASE + '/', BASE + '/products', BASE + '/product/a',
                      BASE + '/category/fashion', BASE + '/journal/article'})
        first = list(seed_queue(seeds))[:6]
        self.assertIn(BASE + '/product/a', first)
        self.assertIn(BASE + '/journal/article', first)
        self.assertIn(BASE + '/category/fashion', first)


if __name__ == '__main__':
    unittest.main()
