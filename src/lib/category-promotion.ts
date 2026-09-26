/**
 * THE ONE PROMOTION PREDICATE (owner UNIT L, 2026-09-26).
 *
 * "A category is promotable when it holds at least one live published
 * product, directly or through its children. The homepage showcase, the
 * header nav, the footer and the sitemap must all read that same predicate.
 * The P8 contradiction occurred because four surfaces decided
 * independently; this removes the possibility rather than the instance."
 *
 * PROMOTABLE ≠ EXISTS: category pages stay live and reachable by direct URL
 * with their existing honest empty state (UNIT L item 3). This gate controls
 * PROMOTION only — homepage tile, header nav link, footer link, sitemap
 * entry. It never 404s a page and never removes children.
 *
 * AUTO-REVEAL (item 2): the predicate is evaluated per request against the
 * live DB — no cache, no flag to flip — so the moment an empty category
 * receives its first published product it reappears on all four surfaces
 * with no further work by anyone. The cross-surface guard
 * (promotion-consistency.guard.test.ts) proves the four flip together.
 *
 * WHY THE IMAGE-SAFETY NOTE LIVES HERE: every promoted surface renders the
 * category's image (homepage tile, banner). A product-adjacent or
 * homepage-adjacent image is a different exposure class from a buried one
 * (UNIT K2) — promoting a category necessarily promotes its image onto a
 * higher-traffic surface, which is exactly why promotion is EARNED by
 * catalogue content rather than set by a flag.
 *
 * The SQL is the sitemap's P8 main-category gate, moved here VERBATIM and
 * now imported by the sitemap — one query text, four consumers, one place
 * to change. Order follows sort_order, mirroring the previous surfaces.
 */
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';

export function getPromotableCategorySlugs(): Set<string> {
  ensureDbReady();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.slug FROM categories c
       WHERE c.parent_id IS NULL
         AND EXISTS (
           SELECT 1 FROM products p
           WHERE (p.category_id = c.id OR p.subcategory_id = c.id
                  OR p.category_id IN (SELECT id FROM categories WHERE parent_id = c.id))
             AND p.status = 'published' AND p.deleted_at IS NULL
         )
       ORDER BY c.sort_order`,
    )
    .all() as Array<{ slug: string }>;
  return new Set(rows.map((r) => r.slug));
}

/**
 * For the homepage showcase: filter the featured main categories to
 * promotable ones AND drop each tile's empty children (a promoted parent
 * must not advertise child pages that hold nothing — the same rule the
 * sitemap has applied to subcategories since P8).
 */
export function attachPromotable<
  T extends { id: string; slug: string; children?: Array<{ slug: string }> },
>(featuredCats: T[]): T[] {
  const promotable = getPromotableCategorySlugs();
  return featuredCats
    .filter((c) => promotable.has(c.slug))
    .map((c) => ({
      ...c,
      children: (c.children || []).filter((s) => hasLiveProduct(s.slug)),
    }));
}

/** Subcategory-level gate: at least one live published product in the sub itself. */
export function hasLiveProduct(slug: string): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT 1 FROM categories s
       WHERE s.slug = ?
         AND (
           EXISTS (SELECT 1 FROM products p WHERE (p.category_id = s.id OR p.subcategory_id = s.id)
                   AND p.status = 'published' AND p.deleted_at IS NULL)
         )`,
    )
    .get(slug);
  return !!row;
}
