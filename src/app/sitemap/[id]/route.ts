import { ensureDbReady } from '@/lib/init';
import { buildSitemapEntries } from '@/lib/sitemap-entries';
import { renderUrlset, shardCount } from '@/lib/sitemap-xml';

/**
 * /sitemap/<n>.xml — one shard of the catalogue (45,000 URLs maximum).
 *
 * Only referenced when /sitemap.xml is an index, but answerable at any size so a
 * crawler holding an older index never 404s. A number past the end is clamped to
 * the last shard, so a stale index entry still receives content.
 */
export const dynamic = 'force-dynamic';
export const revalidate = 300;

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const params = await context.params;
  // "3" or "3.xml" — the extension is cosmetic.
  const n = Number.parseInt(String(params?.id ?? '').replace(/\.xml$/i, ''), 10);
  if (!Number.isFinite(n) || n < 1) {
    return new Response('Not found', { status: 404 });
  }

  const entries = buildSitemapEntries();
  const total = shardCount(entries.length);
  const index = Math.min(n, total);
  const start = (index - 1) * 45000;
  const shard = entries.slice(start, start + 45000);

  return new Response(renderUrlset(shard), {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=300',
      'X-Sitemap-Shard': String(index),
      'X-Sitemap-Shards': String(total),
    },
  });
}
