/**
 * PUBLIC SEARCH INDEX — what the autocomplete is allowed to know.
 *
 * 2026-11-26 (owner request, §8 "continuous catalogue data updates"). The
 * suggestion engine needs a snapshot of everything a visitor may legitimately
 * be offered: published products, their brands, the department tree, active
 * collections and published articles. Building that snapshot on every keystroke
 * would be the "full database retrieval on every keystroke" the brief forbids,
 * so it is loaded once and cached in-process for a short window.
 *
 * Freshness, in order of preference:
 *   1. Admin/API writes call `invalidateSearchIndex()` — the same process drops
 *      the snapshot immediately, so a product renamed in the panel is
 *      searchable on the next keystroke, with no redeploy.
 *   2. A 45-second TTL covers edits made directly in the database (an operator,
 *      a CSV import, a scheduled job): the snapshot is rebuilt on the next
 *      request after it expires.
 *   3. Nothing is cached across processes, so a deploy or restart starts clean.
 *
 * This is deliberately NOT Supabase Realtime: the brief asks for realtime "only
 * if genuinely necessary", and a 45s TTL plus write-through invalidation is
 * cheaper and cannot leak a subscription to the browser.
 */
import type { SuggestCatalog } from './search-suggest';

export const SEARCH_INDEX_TTL_MS = 45_000;

type Db = { prepare: (sql: string) => { all: (...params: unknown[]) => unknown[] } };

let cached: { catalog: SuggestCatalog; builtAt: number } | null = null;

/** Drop the snapshot. Call after any write that changes public discoverability. */
export function invalidateSearchIndex(): void {
  cached = null;
}

/** Test helper: current snapshot age, or null when nothing is cached. */
export function searchIndexAge(now = Date.now()): number | null {
  return cached ? now - cached.builtAt : null;
}

/**
 * Build the snapshot from the public catalogue. Every query filters to rows a
 * visitor may see: published, not soft-deleted, active collections, published
 * articles, and brands that actually have at least one published product.
 */
export function loadSearchCatalog(db: Db): SuggestCatalog {
  const products = db
    .prepare(
      `SELECT p.name, p.slug, b.name AS brand_name, c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN brands b ON p.brand_id = b.id
         LEFT JOIN categories c ON COALESCE(p.subcategory_id, p.category_id) = c.id
        WHERE p.status = 'published' AND p.deleted_at IS NULL
        ORDER BY p.is_featured DESC, p.name ASC
        LIMIT 500`,
    )
    .all() as {
    name: string;
    slug: string;
    brand_name: string | null;
    category_name: string | null;
    category_slug: string | null;
  }[];

  const categories = db
    .prepare(
      `SELECT c.name, c.slug, c.parent_id AS parent_id, p.slug AS parent_slug, p.name AS parent_name
         FROM categories c
         LEFT JOIN categories p ON c.parent_id = p.id
        WHERE c.slug NOT LIKE '\\_\\_%' ESCAPE '\\'
        ORDER BY c.name ASC
        LIMIT 600`,
    )
    .all() as { name: string; slug: string; parent_id: string | null; parent_slug: string | null; parent_name: string | null }[];

  // Department = the root the row sits under. Products are scoped by the
  // department the visitor picked in the header's scope dropdown, so each
  // product carries its root slug.
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const rootSlug = (slug: string | null): string | null => {
    let current = slug ? bySlug.get(slug) : undefined;
    let guard = 0;
    while (current?.parent_slug && guard < 8) {
      const parent = bySlug.get(current.parent_slug);
      if (!parent) break;
      current = parent;
      guard += 1;
    }
    return current?.slug ?? slug;
  };

  const brands = db
    .prepare(
      `SELECT DISTINCT b.name, b.slug
         FROM brands b
         JOIN products p ON p.brand_id = b.id
        WHERE p.status = 'published' AND p.deleted_at IS NULL
        ORDER BY b.name ASC`,
    )
    .all() as { name: string; slug: string }[];

  const collections = db
    .prepare(`SELECT name, slug FROM collections WHERE is_active = 1 ORDER BY sort_order ASC, name ASC LIMIT 100`)
    .all() as { name: string; slug: string }[];

  // Head-to-head pages are their own table and their own URL space (/compare/).
  // They are published content the visitor may legitimately be offered, so they
  // belong in the snapshot for the same reason articles do.
  const comparisons = db
    .prepare(
      `SELECT title, slug FROM comparisons
        WHERE status = 'published'
        ORDER BY title ASC LIMIT 200`,
    )
    .all() as { title: string; slug: string }[];

  const articles = db
    .prepare(
      `SELECT title, slug FROM articles
        WHERE status = 'published' AND deleted_at IS NULL
        ORDER BY published_at DESC LIMIT 200`,
    )
    .all() as { title: string; slug: string }[];

  return {
    products: products.map((p) => ({
      name: p.name,
      slug: p.slug,
      brand_name: p.brand_name,
      category_name: p.category_name,
      department_slug: rootSlug(p.category_slug),
    })),
    brands,
    categories: categories.map((c) => ({
      name: c.name,
      slug: c.slug,
      parent_name: c.parent_name,
      is_department: !c.parent_id,
    })),
    collections,
    articles,
    comparisons,
  };
}

/** Cached snapshot: the one call the route makes. */
export function getSearchCatalog(db: Db, now = Date.now()): SuggestCatalog {
  if (cached && now - cached.builtAt < SEARCH_INDEX_TTL_MS) return cached.catalog;
  const catalog = loadSearchCatalog(db);
  cached = { catalog, builtAt: now };
  return catalog;
}
