/**
 * /llms.txt — the site's index for language models (llmstxt.org).
 *
 * A markdown file at the root that tells an assistant, in one fetch, what this
 * site is, what it covers and where the real pages are. Everything in it is
 * generated from the site's own database at request time: if a department does
 * not exist, it is not linked; if it is renamed, the link follows. No invented
 * URLs, no login links, no admin routes, no API endpoints.
 *
 * Serve via `public/llms.txt` when the content is static — this one is not,
 * because the department list and the product/journal counts come from the DB.
 */
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';
import { SITE_URL } from '@/lib/structured-data';

export const dynamic = 'force-dynamic';

const DESCRIPTION =
  'Alaya Insider is an independent editorial shopping guide. It curates products across ' +
  '15 departments, explains what makes each category worth browsing, and links every ' +
  'product out to the retailer. It does not sell anything itself and does not take orders.';

export function GET() {
  let departments: Array<{ slug: string; name: string; children: number }> = [];
  let productCount = 0;
  let journalCount = 0;

  try {
    ensureDbReady();
    const db = getDb();
    departments = db
      .prepare(
        `SELECT c.slug, c.name,
                (SELECT COUNT(*) FROM categories k WHERE k.parent_id = c.id) AS children
         FROM categories c
         WHERE c.parent_id IS NULL AND c.slug != ?
         ORDER BY c.sort_order, c.name`,
      )
      .all(PARKED_ANCHOR) as Array<{ slug: string; name: string; children: number }>;
    productCount = (db
      .prepare("SELECT COUNT(*) AS n FROM products WHERE status = 'published' AND deleted_at IS NULL")
      .get() as any)?.n ?? 0;
    journalCount = (db
      .prepare("SELECT COUNT(*) AS n FROM articles WHERE status = 'published' AND deleted_at IS NULL")
      .get() as any)?.n ?? 0;
  } catch {
    // No database yet (fresh clone, build step): still serve a valid file.
  }

  const lines: string[] = [
    '# Alaya Insider',
    '',
    `> ${DESCRIPTION}`,
    '',
    'Prices: this site does not store or republish retailer prices as if they were offers. A ' +
      'product page says "See live price on Amazon" and the live price is fetched at request ' +
      'time, so treat any figure as a snapshot and the retailer as the source of truth. ' +
      'Affiliate links are marked as such on every page that carries them.',
    '',
    '## Departments',
    '',
  ];

  for (const d of departments) {
    const sub = d.children === 1 ? '1 category' : `${d.children} categories`;
    lines.push(`- [${d.name}](${SITE_URL}/category/${d.slug}): ${sub} of curated picks.`);
  }

  lines.push('', '## Discover', '');
  lines.push(`- [All products](${SITE_URL}/products): every published pick (${productCount} live).`);
  lines.push(`- [All departments](${SITE_URL}/categories): the 15-department index.`);
  lines.push(`- [Collections](${SITE_URL}/collections): themed edits.`);
  lines.push(`- [Brands](${SITE_URL}/brands): every brand the site covers.`);
  lines.push(`- [Comparisons](${SITE_URL}/compare): side-by-side product comparisons.`);
  lines.push(`- [Journal](${SITE_URL}/journal): buying guides and analysis (${journalCount} published).`);
  lines.push(`- [Search](${SITE_URL}/search?q=): plain query URL, HTML response.`);

  lines.push('', '## About', '');
  lines.push(`- [About Alaya Insider](${SITE_URL}/about): what the site is and how it earns.`);
  lines.push(`- [Contact](${SITE_URL}/contact): the contact form and address.`);
  lines.push(`- [Affiliate disclosure](${SITE_URL}/affiliate-disclosure): how affiliate links work.`);
  lines.push(`- [Privacy policy](${SITE_URL}/privacy-policy): what is collected and for how long.`);
  lines.push(`- [Cookie policy](${SITE_URL}/cookie-policy): the one session cookie, and nothing else.`);

  lines.push('', '## Optional', '');
  lines.push(`- [Terms of service](${SITE_URL}/terms): the terms of use.`);
  lines.push(`- [Sitemap](${SITE_URL}/sitemap.xml): every indexable URL.`);
  lines.push(`- [robots.txt](${SITE_URL}/robots.txt): crawl and content-signal policy.`);
  lines.push('');

  return new Response(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
