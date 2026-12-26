import { ensureDbReady } from '@/lib/init';
import { buildSitemapEntries } from '@/lib/sitemap-entries';
import { renderUrlset, shardCount, shardOf } from '@/lib/sitemap-xml';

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
  const id = String(params?.id ?? '');
  if (!/^[1-9][0-9]{0,6}(?:\.xml)?$/.test(id)) {
    return new Response('Not found', { status: 404 });
  }

  const n = Number.parseInt(id, 10);
  const entries = buildSitemapEntries();
  const total = shardCount(entries.length);
  const index = Math.min(n, total);
  const shard = shardOf(entries, index);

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
