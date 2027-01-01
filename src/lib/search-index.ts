import {regionalCatalogueSql} from './global-market-scope';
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
import { getCatalogueRevision } from './catalogue-revision';
import { expandSearchAliases } from './search-aliases';
import { collapseSynonymousWords } from './search-synonyms';
import { authoredShelfFilter, authoredSearchShelf, chinoAdultGender, autocompleteTypeAlternatives, productTypeFilter, productTypeIntent, productTypeModifierTerms } from './product-search-relevance';
import { foldWords } from './fuzzy-match';

export const SEARCH_INDEX_TTL_MS = 45_000;

type ProductRow = {
  name: string;
  slug: string;
  brand_name: string | null;
  category_name: string | null;
  category_slug: string | null;
  category_parent_slug:string|null;
};

type Db = { prepare: (sql: string) => { all: (...params: unknown[]) => unknown[]; get: (...params: unknown[]) => unknown } };

type Cache={ catalog: SuggestCatalog; builtAt: number; revision: number | null };
let cached:Cache|null=null;
let restrictedCached:Cache|null=null;

/** Drop the snapshot. Call after any write that changes public discoverability. */
export function invalidateSearchIndex(): void {
  cached = null;restrictedCached=null;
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
export function loadSearchCatalog(db: Db, stockedOnly = false,country?:string|null): SuggestCatalog {
  const region=regionalCatalogueSql(country),plain=regionalCatalogueSql(country,'');
  const products = db
    .prepare(
      `SELECT p.name, p.slug, b.name AS brand_name, c.name AS category_name, c.slug AS category_slug, cp.slug AS category_parent_slug
         FROM products p
         LEFT JOIN brands b ON p.brand_id = b.id
         LEFT JOIN categories c ON COALESCE(p.subcategory_id, p.category_id) = c.id
         LEFT JOIN categories cp ON cp.id=c.parent_id
        WHERE p.status = 'published' AND p.deleted_at IS NULL${region}
        ORDER BY p.is_featured DESC, p.name ASC
        LIMIT 500`,
    )
    .all() as {
    name: string;
    slug: string;
    brand_name: string | null;
    category_name: string | null;
    category_slug: string | null;
  category_parent_slug:string|null;
  }[];

  const categories = db
    .prepare(
      `WITH RECURSIVE stocked(id) AS (
         SELECT DISTINCT category_id FROM products WHERE status='published' AND deleted_at IS NULL${plain} AND category_id IS NOT NULL
         UNION SELECT DISTINCT subcategory_id FROM products WHERE status='published' AND deleted_at IS NULL${plain} AND subcategory_id IS NOT NULL
         UNION SELECT child.parent_id FROM categories child JOIN stocked s ON s.id=child.id WHERE child.parent_id IS NOT NULL
       )
       SELECT c.name, c.slug, c.parent_id AS parent_id, p.slug AS parent_slug, p.name AS parent_name
         FROM categories c
         LEFT JOIN categories p ON c.parent_id = p.id
        WHERE ${stockedOnly ? "c.id IN (SELECT id FROM stocked) AND " : ""}c.slug NOT LIKE '\\_\\_%' ESCAPE '\\'
        ORDER BY c.name ASC
        LIMIT 2000`,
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
        WHERE p.status = 'published' AND p.deleted_at IS NULL${region}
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
      category_slug:p.category_slug,
      category_parent_slug:p.category_parent_slug,
      department_slug: rootSlug(p.category_slug),
    })),
    brands,
    categories: categories.map((c) => ({
      name: c.name,
      slug: c.slug,
      parent_name: c.parent_name,
      parent_slug: c.parent_slug,
      is_department: !c.parent_id,
    })),
    collections,
    articles,
    comparisons,
  };
}

/** Cached snapshot: the one call the route makes. */
export function getSearchCatalog(db: Db, now = Date.now(),country?:string|null): SuggestCatalog {
  const restricted=Boolean(regionalCatalogueSql(country)),prior=restricted?restrictedCached:cached;
  // Read the shared DB clock before using a process-local cache. A save on a
  // different Node worker changes this value and forces a rebuild immediately.
  const before = getCatalogueRevision(db);
  if (prior && prior.revision === before && now - prior.builtAt < SEARCH_INDEX_TTL_MS) return prior.catalog;
  let catalog = loadSearchCatalog(db, true,country);
  let revision = getCatalogueRevision(db);
  // Do not cache a mixed snapshot if another admin save commits during loading.
  if (revision !== before) {
    catalog = loadSearchCatalog(db, true,country);
    revision = getCatalogueRevision(db);
  }
  if(restricted)restrictedCached={catalog,builtAt:now,revision};else cached={catalog,builtAt:now,revision};
  return catalog;
}

/**
 * ── PRODUCTS BEYOND THE SNAPSHOT ────────────────────────────────────────────
 *
 * Owner's target is 2,00,000 products (docs/CAPACITY-2-LAKH.md). The snapshot
 * above is a *priming* payload that a browser downloads, so it is capped at 500
 * products by necessity — which means a pure snapshot engine can only ever
 * suggest 500 of those 200,000. The 500 it keeps are the featured ones, so the
 * defect hides perfectly in a small catalogue and appears only as "my new
 * product never suggests" once the catalogue is big.
 *
 * So the server answer is completed by SQL: published products whose name starts
 * with the query (index-friendly `LIKE 'q%'`) or contains the query at a word
 * start (`LIKE '% q%'`), newest-relevance first. Bounded by `limit`, parameter
 * bound (never concatenated), and only ever over rows a visitor may see.
 *
 * This is one indexed-ish scan per settled keystroke, not one per keystroke: the
 * client debounces, and the query is a point lookup rather than "load the
 * catalogue".
 */
export function searchPublishedProducts(
  db: Db,
  query: string,
  limit = 40,
  resolveDepartment: (slug: string | null) => string | null = (slug) => slug,
  allowWordStart = true,
  departmentSlug = '',country?:string|null,
): SuggestCatalog['products'] {
  const needle = expandSearchAliases(query.trim()).toLowerCase();
  if (!needle) return [];
  const bounded = Math.min(Math.max(limit, 1), 100);
  const matchQuery = collapseSynonymousWords(expandSearchAliases(query.trim()));
  const exactIntent = productTypeIntent(matchQuery);
  const typeIntent = productTypeIntent(matchQuery, true);
  const typeGuard = productTypeFilter(matchQuery, !exactIntent, query.trim());
  const guardSql = typeGuard ? ` AND ${typeGuard.sql}` : '';
  const guardParams = typeGuard?.params ?? [];
  const scoped = Boolean(departmentSlug);
  const deptCte = scoped ? `WITH RECURSIVE suggest_dept(id) AS (
    SELECT id FROM categories WHERE slug=? AND parent_id IS NULL
    UNION SELECT c.id FROM categories c JOIN suggest_dept d ON c.parent_id=d.id
  )` : '';
  const deptFilter = scoped ? ' AND (p.category_id IN (SELECT id FROM suggest_dept) OR p.subcategory_id IN (SELECT id FROM suggest_dept))' : '';
  const deptParams = scoped ? [departmentSlug] : [];

  const select = `${deptCte} SELECT p.name, p.slug, b.name AS brand_name, c.name AS category_name, c.slug AS category_slug, cp.slug AS category_parent_slug
        FROM products p
        LEFT JOIN brands b ON p.brand_id = b.id
        LEFT JOIN categories c ON COALESCE(p.subcategory_id, p.category_id) = c.id
         LEFT JOIN categories cp ON cp.id=c.parent_id
       WHERE p.status = 'published' AND p.deleted_at IS NULL${regionalCatalogueSql(country)}${deptFilter}`;

  const shelf=authoredShelfFilter(matchQuery);
  if(shelf){
    const exact=db.prepare(select+' AND '+shelf.sql+' ORDER BY length(p.name),p.name LIMIT ?').all(...deptParams,...shelf.params,bounded) as ProductRow[];
    return exact.map(p=>({name:p.name,slug:p.slug,brand_name:p.brand_name,category_name:p.category_name,category_slug:p.category_slug,
      category_parent_slug:p.category_parent_slug,department_slug:resolveDepartment(p.category_slug)}));
  }

  // ── PREFIX, as a RANGE, so the index is used ─────────────────────────────
  // `lower(name) LIKE 'be%'` cannot use idx_products_name_lower (SQLite's LIKE
  // optimisation requires a plain column); `lower(name) >= 'be' AND
  // lower(name) < 'bf'` can, and is the same question. Measured on 2,00,000
  // products: 0.01 ms, against ~70 ms for a scan.
  const upper = `${needle.slice(0, -1)}${String.fromCharCode(needle.charCodeAt(needle.length - 1) + 1)}`;
  const rows = db
    .prepare(`${select} AND lower(p.name) >= ? AND lower(p.name) < ?${guardSql} ORDER BY length(p.name) ASC, p.name ASC LIMIT ?`)
    .all(...deptParams, needle, upper, ...guardParams, bounded) as ProductRow[];

  // ── "at a word start" is a scan, so it is bounded by the catalogue size ──
  // Mid-word matches ("… Leaf Body Cleanser" for "body") are what make the list
  // feel intelligent, but nothing indexes them. On a small catalogue the scan is
  // a few milliseconds and always worth it; on a 2-lakh catalogue it is ~70 ms
  // per keystroke, which is exactly the "full scan on every character" the brief
  // forbids — so above ~5,000 the prefix answer stands alone. The caller decides.
  if (allowWordStart) {
    const more = db
      .prepare(
        `${select} AND lower(p.name) LIKE ? ESCAPE '\\'
          AND lower(p.name) NOT LIKE ? ESCAPE '\\'
          ${guardSql} ORDER BY length(p.name) ASC, p.name ASC LIMIT ?`,
      )
      .all(...deptParams, `% ${needle.replace(/[%_\\]/g, (m) => `\\${m}`)}%`, `${needle.replace(/[%_\\]/g, (m) => `\\${m}`)}%`, ...guardParams, bounded) as ProductRow[];
    for (const row of more) if (!rows.some((r) => r.slug === row.slug)) rows.push(row);
  }

  // The production SQLite database already maintains an FTS5 title/brand
  // index for every product. Use it for a bounded word-prefix lookup on
  // larger catalogues: "socks" must find Brand Ankle Socks, not only brand
  // names beginning with Socks. No full-table scan per keystroke.
  if (!allowWordStart && needle.length >= 3 && rows.length < bounded) {
    const quoted = (word: string) => '"' + word + '"*';
    const tokens = [...new Set(foldWords(matchQuery).filter((word) => word.length >= 2))].slice(0, 12);
    const typeColumn = typeIntent?.categoryNames.length ? "{name category subcategory}" : "name";
    // FTS splits "T-Shirt" and "T shirt" into two tokens. The SQL
    // class predicate still rejects ordinary shirts after candidate lookup.
    const typeTerms = typeIntent?.type[0] === 'tshirt' ? [...typeIntent.type, 't shirt'] : typeIntent?.type[0]==='polo tshirt'? [...typeIntent.type,...typeIntent.type.filter(t=>t.includes('tshirt')).map(t=>t.replace('tshirt','t shirt'))] : typeIntent?.type;
    const type = typeTerms ? "(" + typeTerms.map((word) => typeColumn + " : " + quoted(word)).join(" OR ") + ")" : "";
    // The SQL guard validates adult gender by exact title/wardrobe identity. FTS is only
    // a candidate lookup; requiring a title gender token would discard valid tagged chinos.
    const modifiers = exactIntent ? exactIntent.modifiers.filter(word=>exactIntent.type[0]!=='chino'||!chinoAdultGender(word)) : typeIntent ? [] : tokens;
    const parts = [...(type ? [type] : []), ...modifiers.map(word => {
      const terms = exactIntent ? productTypeModifierTerms(word) : [word];
      return '(' + terms.map(term => "{name brand} : " + quoted(term)).join(' OR ') + ')';
    })];
    const expression = parts.join(" AND ");
    if (expression) {
      try {
        const indexed = select.replace('FROM products p', 'FROM product_search JOIN products p ON p.rowid = product_search.rowid');
        const extra = db.prepare(indexed + ' AND product_search MATCH ?' + guardSql +
          ' ORDER BY bm25(product_search, 0, 10, 4, 0, 0, 0), length(p.name), p.name LIMIT ?')
          .all(...deptParams, expression, ...guardParams, bounded) as ProductRow[];
        for (const row of extra) if (!rows.some((r) => r.slug === row.slug)) rows.push(row);
      } catch {
        // FTS5 may be absent on a newly prepared or PostgreSQL database. The
        // prefix results remain valid; never invent records or scan on every key.
      }
    }
  }

  return rows.slice(0, bounded).map((p) => ({
    name: p.name,
    slug: p.slug,
    brand_name: p.brand_name,
    category_name: p.category_name,
    category_slug:p.category_slug,
      category_parent_slug:p.category_parent_slug,
    department_slug: resolveDepartment(p.category_slug),
  }));
}

/**
 * Department (root) resolver for rows that arrive from SQL rather than from the
 * snapshot: walk `parent_name` upwards through the cached category list, with a
 * depth guard so a corrupt tree cannot loop forever.
 */
export function departmentResolver(
  categories: SuggestCatalog['categories'],
): (slug: string | null) => string | null {
  const bySlug = new Map(categories.map((c) => [c.slug, c]));
  const byName = new Map(categories.map((c) => [c.name, c]));
  return (slug) => {
    let current = slug ? bySlug.get(slug) : undefined;
    let guard = 0;
    while (current?.parent_name && guard < 8) {
      const parent = current.parent_slug ? bySlug.get(current.parent_slug) : byName.get(current.parent_name);
      if (!parent) break;
      current = parent;
      guard += 1;
    }
    return current?.slug ?? slug;
  };
}

/**
 * Union of two product lists by slug, keeping the first occurrence. Used to put
 * the complete SQL answer in front of the (featured-first) priming snapshot
 * without duplicating rows — `buildSuggestions` then scores and de-dupes once.
 */
export function mergeProducts(
  primary: SuggestCatalog['products'],
  secondary: SuggestCatalog['products'],
  cap = 400,
): SuggestCatalog['products'] {
  const seen = new Set<string>();
  const out: SuggestCatalog['products'] = [];
  for (const row of [...primary, ...secondary]) {
    if (seen.has(row.slug)) continue;
    seen.add(row.slug);
    out.push(row);
    if (out.length >= cap) break;
  }
  return out;
}

/** A partial class term may need a complete-class lookup before the strict
 * result gate can work. The render engine still verifies each displayed text
 * suggestion against these real rows. Limit both the number of lookups and
 * the rows per lookup; an exact submitted class follows the existing query.
 */
export function searchSuggestionCandidates(db: Db, catalog: SuggestCatalog, query: string, departmentSlug = '',country?:string|null): SuggestCatalog['products'] {
  const resolve = departmentResolver(catalog.categories);
  const allowWordStart = catalog.products.length < 500;
  const scope = catalog.categories.some(c => c.slug === departmentSlug && c.is_department) ? departmentSlug : '';
  if(authoredSearchShelf(query))return searchPublishedProducts(db,query,40,resolve,allowWordStart,scope,country);
  const alternatives = autocompleteTypeAlternatives(query);
  const completed = alternatives.flatMap(term => searchPublishedProducts(db, term, 20, resolve, allowWordStart, scope,country));
  return completed.length ? completed : searchPublishedProducts(db, query, 40, resolve, allowWordStart, scope,country);
}
