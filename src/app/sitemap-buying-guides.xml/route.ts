import { buyingNotes } from '@/lib/buying-notes';
import { canonicalFor } from '@/lib/seo';
import { renderUrlset } from '@/lib/sitemap-xml';

/** A small, separately monitorable sitemap of the existing measurement guides.
 * No catalogue query, lastmod guesses, changes to the main sitemap or promises
 * that a search engine will index these pages. */
export const dynamic = 'force-static';

export function GET() {
  const entries = buyingNotes.map(guide => ({ url: canonicalFor('/buying-guides/' + guide.slug) }));
  return new Response(renderUrlset(entries), {
    status: 200,
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300, s-maxage=300' },
  });
}
