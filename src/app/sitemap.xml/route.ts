import { ensureDbReady } from '@/lib/init';
import { buildSitemapEntries } from '@/lib/sitemap-entries';
import { renderUrlset, renderSitemapIndex, shardCount, SITEMAP_URL_LIMIT } from '@/lib/sitemap-xml';

/**
 * /sitemap.xml — the one URL robots.txt names, and the one crawlers have cached.
 *
 * Small catalogue: this is the complete sitemap, exactly as before.
 * Large catalogue: this becomes a sitemap INDEX pointing at /sitemap-1.xml … n (root scope),
 * because a single file may hold 50,000 URLs and the site must be able to reach
 * two lakh products without ever emitting an invalid sitemap.
 *
 * force-dynamic for the reason the metadata route documented: the build must not
 * execute this file (it reads the live database), and the answer has to follow
 * the catalogue. Regeneration is bounded by the response's own cache header.
 */
export const dynamic = 'force-dynamic';
export const revalidate = 300;

export function GET() {
  ensureDbReady();
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com';
  const entries = buildSitemapEntries();
  const shards = shardCount(entries.length);
  const xml = shards === 1 ? renderUrlset(entries) : renderSitemapIndex(baseUrl, shards);

  return new Response(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      // Five minutes, matching the previous `revalidate` — a sitemap is polled,
      // not read by people.
      'Cache-Control': 'public, max-age=300, s-maxage=300',
      'X-Sitemap-Urls': String(entries.length),
      'X-Sitemap-Shards': String(shards),
      'X-Sitemap-Shard-Size': String(SITEMAP_URL_LIMIT),
    },
  });
}
