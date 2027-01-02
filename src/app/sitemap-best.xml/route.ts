import getDb from '@/lib/db';
import { ensureDbReady } from '@/lib/init';
import { buildSitemapEntries } from '@/lib/sitemap-entries';
import { renderUrlset } from '@/lib/sitemap-xml';

/** A short sitemap of the pages worth crawling first: guides, articles and the
 * products that link to a brand's own store. Every URL is taken from the one
 * sitemap list, so this can never advertise a page the main sitemap would not.
 * The main sitemap is unchanged. */
export const dynamic = 'force-dynamic';

const BRAND_LINKS = ['%linksredirect.com%', '%campaign_id=10125&%', '%campaign_id=11241&%', '%campaign_id=12979&%', '%campaign_id=13524&%', '%naiawork.com/g/%'];

export function GET() {
  ensureDbReady();
  const where = BRAND_LINKS.map(() => "COALESCE(india_affiliate_url, '') || ' ' || COALESCE(global_affiliate_url, '') LIKE ?").join(' OR ');
  const rows = getDb()
    .prepare(`SELECT slug FROM products WHERE status = 'published' AND deleted_at IS NULL AND (${where})`)
    .all(...BRAND_LINKS) as Array<{ slug: string }>;
  const best = new Set(rows.map((row) => `/product/${row.slug}`));
  const entries = buildSitemapEntries().filter((entry) => {
    const path = new URL(entry.url).pathname;
    return path === '/' || path === '/journal' || /^\/(journal|buying-guides)\//.test(path) || best.has(path);
  });
  return new Response(renderUrlset(entries), {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=300' },
  });
}
