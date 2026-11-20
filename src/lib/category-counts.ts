/**
 * UNIT O item 2: live counts by slug.
 *
 * Counts published, non-deleted products in the node's whole subtree.
 * The SQL is the sitemap's P8 main-category gate moved here, so the number
 * on the rail can never disagree with the number of cards on the page.
 *
 * Usage:
 *   import { liveCountsBySlug } from '@/lib/category-counts';
 *   const counts = liveCountsBySlug();
 *   // counts.get('fashion') => 127
 *
 * The returned Map is keyed by category slug and valued by product count.
 * When the count is 0, the caller should render nothing — no "(0)".
 */
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';

export function liveCountsBySlug(): Map<string, number> {
  ensureDbReady();
  const db = getDb();

  // Same SQL the sitemap uses for P8 main-category gate:
  // published, non-deleted products in the node's whole subtree.
  const rows = db.prepare(
    `SELECT c.slug,
      (SELECT COUNT(*)
       FROM products p
       WHERE (p.category_id = c.id OR p.subcategory_id = c.id
              OR p.category_id IN (SELECT id FROM categories WHERE parent_id = c.id))
         AND p.status = 'published' AND p.deleted_at IS NULL) AS _count
     FROM categories c
     WHERE c.parent_id IS NULL
       AND c.slug != ?  -- exclude parked anchor
     ORDER BY c.sort_order, c.name`,
  ).all('parked-anchor') as Array<{ slug: string; _count: number }>;

  return new Map(rows.map((r) => [r.slug, r._count]));
}