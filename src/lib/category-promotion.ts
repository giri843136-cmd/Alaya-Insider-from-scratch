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
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';

export function getPromotableCategorySlugs(): Set<string> {
  ensureDbReady();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.slug FROM categories c
       WHERE c.parent_id IS NULL
         AND c.slug != ?
         AND EXISTS (
           SELECT 1 FROM products p
           WHERE (p.category_id = c.id OR p.subcategory_id = c.id
                  OR p.category_id IN (SELECT id FROM categories WHERE parent_id = c.id))
             AND p.status = 'published' AND p.deleted_at IS NULL
         )
       ORDER BY c.sort_order`,
    )
    .all(PARKED_ANCHOR) as Array<{ slug: string }>;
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

/**
 * UNIT W (owner rulings, 2026-09-28): the header and footer nav were
 * hard-coded to the LEGACY main slugs (fashion/home/travel/lifestyle...).
 * After the 15-main reconciliation those slugs are DEMOTED CHILDREN, so a
 * hard-coded nav would render zero category links and could never name a
 * new main. The nav reads THE ONE PREDICATE from the DB.
 */
/**
 * 2026-11-20 (owner): "in filter option only 3 departments is showing it should
 * show all departments". Returns EVERY parentless category the owner has
 * published, excluding the parked subtree (__parked-legacy__ and descendants).
 * The promotable predicate still controls ordering/badging, never visibility.
 * One query plus the existing set lookup — no N+1.
 */
export function getNavDepartments(): Array<{ slug: string; name: string; is_live: boolean }> {
  return getDepartmentsWithVisibility()
    .filter((d) => d.show_in_nav === 1)
    .map((d) => ({ slug: d.slug, name: d.name, is_live: d.is_live }));
}

/**
 * JOB B (owner, 2026-11-20): the admin Storefront Chrome screen toggles
 * `show_in_nav` per department, so it needs the full list INCLUDING the
 * hidden ones. One query either way. Never used by the storefront.
 */
export function getDepartmentsWithVisibility(): Array<{
  slug: string;
  name: string;
  is_live: boolean;
  show_in_nav: number;
  sort_order: number;
}> {
  ensureDbReady();
  const db = getDb();
  const promotable = getPromotableCategorySlugs();
  const rows = db
    .prepare(
      `SELECT slug, name, sort_order, show_in_nav FROM categories
       WHERE parent_id IS NULL
         AND slug != ?
       ORDER BY sort_order, name`,
    )
    .all(PARKED_ANCHOR) as Array<{ slug: string; name: string; sort_order: number; show_in_nav: number | null }>;
  return rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    is_live: promotable.has(r.slug),
    show_in_nav: r.show_in_nav === 0 ? 0 : 1,
    sort_order: r.sort_order ?? 0,
  }));
}

/**
 * DEPRECATED 2026-11-20: use getNavDepartments() instead.
 * This filter still exists for backward compatibility with tests.
 */
export function getPromotedNavCategories(): Array<{ slug: string; name: string }> {
  // DEPRECATED 2026-11-20: use getNavDepartments() instead.
  // This filter still exists for backward compatibility with tests.
  ensureDbReady();
  const db = getDb();
  const promotable = getPromotableCategorySlugs();
  const rows = db
    .prepare(
      `SELECT slug, name FROM categories
       WHERE parent_id IS NULL
       ORDER BY sort_order`,
    )
    .all() as Array<{ slug: string; name: string }>;
  return rows.filter((r) => promotable.has(r.slug));
}

/**
 * UNIT O item 2: does a CTA target pass the promotion predicate?
 * Non-category URLs (/products, /collections, external…) are untouched —
 * the gate is the predicate, not a censor. /category/<main> passes iff the
 * main is promotable; /category/<main>/<sub> passes iff the sub itself
 * holds a live published product.
 */
export function isCategoryUrlPromotable(url: string | null | undefined): boolean {
  if (!url) return true;
  const path = url.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (!path.startsWith('/category/')) return true;
  const parts = path.split('/').filter(Boolean); // ['category', main, sub?]
  if (parts.length < 2) return true; // bare /category — the categories index
  if (parts.length >= 3) return hasLiveProduct(parts[2]);
  return getPromotableCategorySlugs().has(parts[1]);
}

/**
 * UNIT O item 2: the hero is the FIFTH promotion surface (the most
 * prominent one — Unit L covered tiles/nav/footer/sitemap and missed it).
 * A slide whose PRIMARY CTA targets a non-promotable category cannot render
 * at all; a SECONDARY CTA targeting one is stripped while the slide stays.
 * Slide COPY is never changed — only whether it renders.
 */
export function gateHeroSlides<T extends Record<string, any>>(slides: T[]): T[] {
  return slides
    .filter((s) => isCategoryUrlPromotable(s.primary_cta_url))
    .map((s) =>
      s.secondary_cta_url && !isCategoryUrlPromotable(s.secondary_cta_url)
        ? { ...s, secondary_cta_url: '', secondary_cta_label: '' }
        : s,
    );
}
