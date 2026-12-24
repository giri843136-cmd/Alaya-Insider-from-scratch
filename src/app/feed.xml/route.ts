import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { safeArticleDisplay } from '@/lib/seo';

export const dynamic = 'force-dynamic';

// Journal RSS feed: latest published articles, newest first.
export async function GET() {
  ensureDbReady();
  const articles = getDb()
    .prepare(
      `SELECT a.title, a.slug, a.excerpt, a.published_at, a.test_period, a.test_method, a.reviewer_name, a.reviewer_date, a.verdict, a.updated_at, ac.name AS category_name
       FROM articles a LEFT JOIN article_categories ac ON ac.id = a.category_id
       WHERE a.status = 'published' AND a.deleted_at IS NULL
       ORDER BY a.published_at DESC LIMIT 30`,
    )
    .all() as any[];
  const esc = (v: string) => String(v || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const items = articles
    .map((raw) => {
      // Same claim gate as the article pages (seo.ts): unbacked "three-month
      // test" / superlative wording must not leak into the feed either.
      const display = safeArticleDisplay(raw);
      const a = { ...raw, title: display.title, excerpt: display.excerpt };
      return `    <item>
      <title>${esc(a.title)}</title>
      <link>https://alayainsider.com/journal/${esc(a.slug)}</link>
      <guid>https://alayainsider.com/journal/${esc(a.slug)}</guid>
      <description>${esc(a.excerpt || '')}</description>
      ${a.category_name ? `<category>${esc(a.category_name)}</category>` : ''}
      ${a.published_at ? `<pubDate>${new Date(a.published_at).toUTCString()}</pubDate>` : ''}
    </item>`;
    })
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Alaya Insider — Journal</title>
    <link>https://alayainsider.com/journal</link>
    <description>Buying guides, comparisons and considered notes from Alaya Insider.</description>
${items}
  </channel>
</rss>`;
  return new NextResponse(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=600' } });
}
