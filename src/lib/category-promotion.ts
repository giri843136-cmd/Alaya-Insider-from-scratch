import {regionalCatalogueSql} from './global-market-scope';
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

/**
 * CAPACITY (owner, 2026-11-27): "in future we will add products upto 2L it should
 * handle everything perfectly."
 *
 * The predicate used to be asked as a CORRELATED EXISTS per category — 452 roots
 * x a 200,000-row product scan, with an OR across category_id/subcategory_id that
 * no index can serve. Measured on a 200,000-product database: 2.65 s for ONE
 * call, and the layout calls it on every public page. The homepage called it
 * once per hero slide: 20.8 s.
 *
 * The predicate itself is unchanged — only how it is evaluated. One pass over the
 * live products gives every category that holds one; promoting a root is then a
 * set lookup on its id or its children's ids, which is what the EXISTS said.
 * Same answers, 2.65 s -> ~0.1 s, and it stays per request (auto-reveal intact).
 */
export type LiveCategoryIndex = {
  /** Category ids that hold at least one live published product (as category or subcategory). */
  ids: Set<string>;
  /** Slugs of those ids. */
  slugs: Set<string>;
  /** parent id -> child ids (one level, as the predicate's IN (SELECT … parent_id = c.id) meant). */
  children: Map<string, string[]>;
  /** id -> slug and slug -> id, for translating between the two. */
  slugById: Map<string, string>;
  idBySlug: Map<string, string>;
  /** Parentless categories, read in the order the nav/footer/sitemap show them. */
  roots: Array<{ id: string; slug: string }>;
};

/** Build the index once per request and pass it down; every helper accepts one. */
export function getLiveCategoryIndex(country?:string|null): LiveCategoryIndex {
  const region=regionalCatalogueSql(country,'');
  ensureDbReady();
  const db = getDb();

  // ONE pass, served by the partial indexes added in schema.ts
  // (idx_products_live_category / idx_products_live_subcategory).
  const liveIds = db
    .prepare(
      `SELECT DISTINCT cid FROM (
         SELECT category_id AS cid FROM products
          WHERE status = 'published' AND deleted_at IS NULL${region} AND category_id IS NOT NULL
         UNION
         SELECT subcategory_id AS cid FROM products
          WHERE status = 'published' AND deleted_at IS NULL${region} AND subcategory_id IS NOT NULL
       )`,
    )
    .all() as Array<{ cid: string }>;

  const cats = db
    .prepare(
      // Every category, exactly as the old EXISTS read them: only the parked
      // anchor itself was ever excluded from the promotable set, and children of
      // live departments still count whatever their parent's status.
      'SELECT id, slug, parent_id FROM categories ORDER BY sort_order, name',
    )
    .all() as Array<{ id: string; slug: string; parent_id: string | null }>;

  const ids = new Set(liveIds.map((r) => r.cid));
  const slugById = new Map<string, string>();
  const idBySlug = new Map<string, string>();
  const children = new Map<string, string[]>();
  const roots: Array<{ id: string; slug: string }> = [];
  const slugs = new Set<string>();

  for (const c of cats) {
    slugById.set(c.id, c.slug);
    idBySlug.set(c.slug, c.id);
    if (ids.has(c.id)) slugs.add(c.slug);
    if (c.parent_id) {
      const list = children.get(c.parent_id) || [];
      list.push(c.id);
      children.set(c.parent_id, list);
    } else if (c.slug !== PARKED_ANCHOR) {
      roots.push({ id: c.id, slug: c.slug });
    }
  }

  return { ids, slugs, children, slugById, idBySlug, roots };
}

/** The one promotion predicate, answered from an index. */
export function getPromotableCategorySlugs(index?: LiveCategoryIndex): Set<string> {
  const idx = index || getLiveCategoryIndex();
  const out = new Set<string>();
  for (const root of idx.roots) {
    const holdsDirectly = idx.ids.has(root.id);
    const holdsInChild = (idx.children.get(root.id) || []).some((childId) => idx.ids.has(childId));
    if (holdsDirectly || holdsInChild) out.add(root.slug);
  }
  return out;
}

/**
 * For the homepage showcase: filter the featured main categories to
 * promotable ones AND drop each tile's empty children (a promoted parent
 * must not advertise child pages that hold nothing — the same rule the
 * sitemap has applied to subcategories since P8).
 */
export function attachPromotable<
  T extends { id: string; slug: string; children?: Array<{ slug: string }> },
>(featuredCats: T[], index?: LiveCategoryIndex): T[] {
  const idx = index || getLiveCategoryIndex();
  const promotable = getPromotableCategorySlugs(idx);
  return featuredCats
    .filter((c) => promotable.has(c.slug))
    .map((c) => ({
      ...c,
      // Same predicate as before, now a set lookup instead of one query per
      // child (a 40-child department meant 40 scans of the whole catalogue).
      children: (c.children || []).filter((s) => hasLiveProduct(s.slug, idx)),
    }));
}

/** Subcategory-level gate: at least one live published product in the sub itself. */
export function hasLiveProduct(slug: string, index?: LiveCategoryIndex): boolean {
  const idx = index || getLiveCategoryIndex();
  return idx.slugs.has(slug);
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
export function getNavDepartments(index?: LiveCategoryIndex): Array<{ slug: string; name: string; is_live: boolean }> {
  return getDepartmentsWithVisibility(index)
    .filter((d) => d.show_in_nav === 1)
    .map((d) => ({ slug: d.slug, name: d.name, is_live: d.is_live }));
}

/**
 * JOB B (owner, 2026-11-20): the admin Storefront Chrome screen toggles
 * `show_in_nav` per department, so it needs the full list INCLUDING the
 * hidden ones. One query either way. Never used by the storefront.
 */
export function getDepartmentsWithVisibility(index = getLiveCategoryIndex()): Array<{
  slug: string;
  name: string;
  is_live: boolean;
  show_in_nav: number;
  sort_order: number;
}> {
  ensureDbReady();
  const db = getDb();
  const promotable = getPromotableCategorySlugs(index);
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
export function isCategoryUrlPromotable(
  url: string | null | undefined,
  index?: LiveCategoryIndex,
): boolean {
  if (!url) return true;
  const path = url.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  if (!path.startsWith('/category/')) return true;
  const parts = path.split('/').filter(Boolean); // ['category', main, sub?]
  if (parts.length < 2) return true; // bare /category — the categories index
  if (parts.length >= 3) return hasLiveProduct(parts[2], index);
  return getPromotableCategorySlugs(index).has(parts[1]);
}

/**
 * UNIT O item 2: the hero is the FIFTH promotion surface (the most
 * prominent one — Unit L covered tiles/nav/footer/sitemap and missed it).
 * A slide whose PRIMARY CTA targets a non-promotable category cannot render
 * at all; a SECONDARY CTA targeting one is stripped while the slide stays.
 * Slide COPY is never changed — only whether it renders.
 */
export function gateHeroSlides<T extends Record<string, any>>(
  slides: T[],
  index?: LiveCategoryIndex,
): T[] {
  // One index for every slide: this used to rebuild the predicate per slide,
  // and at 200,000 products that was the homepage's 20 seconds.
  const idx = index || getLiveCategoryIndex();
  return slides
    .filter((s) => isCategoryUrlPromotable(s.primary_cta_url, idx))
    .map((s) =>
      s.secondary_cta_url && !isCategoryUrlPromotable(s.secondary_cta_url, idx)
        ? { ...s, secondary_cta_url: '', secondary_cta_label: '' }
        : s,
    );
}
