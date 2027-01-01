import {regionalCatalogueSql,marketPriceCurrency} from './global-market-scope';
import { parseBudget, budgetFilter } from '@/lib/search-budget';
import {listingPhoto} from '@/lib/supplier-photo-lookup';
import { getCatalogueRevision } from './catalogue-revision';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { refine, type Refinements } from './shop-filters';
import { atelierMatches } from './atelier-matches';
import { expandSearchAliases, knownSearchCorrection } from './search-aliases';
import { collapseSynonymousWords } from './search-synonyms';
import { SEARCH_PHOTO_ORDER, authoredShelfFilter, authoredSearchShelf, productTypeFilter, productTypeIntent } from './product-search-relevance';
import { normalizeSearchInput, searchPattern } from './search-input';
import { publicProducts } from '@/lib/public-product';
import { rankByFuzzy, suggestTerm, foldWords, parseQuery } from '@/lib/fuzzy-match';
import { buildFuzzyPool, FUZZY_POOL_LIMIT, type PoolDb } from './search-candidates';

/**
 * P5 (owner ruling 2026-09-22): ONE query implementation for the products
 * catalogue, shared by the server-rendered /products page and the public
 * /api/products route. Sharing the implementation is the point: the server
 * render and any client-side fetch can never drift apart, so the page a
 * crawler sees is exactly the page a JS user gets.
 *
 * Public read-only contract (unchanged from the route): published rows only,
 * soft-deleted rows never, public allow-list projection. There is no
 * ?status= or ?admin=true escape hatch here — admin reads use
 * /api/admin/products.
 */
export interface ProductsPageQuery {
  refinements?: Refinements;
  page?: number;
  limit?: number;
  search?: string;
  atelier?: string;
  category?: string;
  brand?: string;
  store?: 'in' | 'us';
  country?:string|null;
  sort?: string;
  featured?: string;
  trending?: string;
  editors_pick?: string;
  minPrice?: string;
  maxPrice?: string;
  minRating?: string;
}

export interface ProductsPageData {
  products: ReturnType<typeof publicProducts>;
  pagination: { page: number; limit: number; total: number; totalPages: number };
  /** The REAL catalogue total — the server render interpolates this. */
  total: number;
  /**
   * TRUE when the exact text match found nothing and these rows are the
   * typo-tolerant close matches. The page says so out loud; it never presents
   * a guess as an exact result.
   */
  fuzzy?: boolean;
  /** The word the visitor most likely meant, when the guess is confident. */
  suggestion?: string | null;
}

export async function getProductsPageData(q: ProductsPageQuery = {}): Promise<ProductsPageData> {
  ensureDbReady();
  const db = getDb();

  const requestedPage = Math.max(1, Math.floor(q.page || 1));
  const limit = Math.min(100, Math.max(1, Math.floor(q.limit || 20)));
  const typed = normalizeSearchInput(q.search).query;
  const visitorCurrency=marketPriceCurrency(q.country);
  const budget = parseBudget(typed,visitorCurrency==='INR'?'in':visitorCurrency==='USD'?'us':null);
  const originalSearch = expandSearchAliases(budget?.term || typed);
  const search = collapseSynonymousWords(originalSearch);
  const category = q.category || '';
  const brand = q.brand || '';
  const currency=visitorCurrency;
  const requestedSort=q.sort || (search && !q.atelier ? 'relevance' : 'newest');
  const sort=(!currency&&['price_asc','price_desc'].includes(requestedSort))?'newest':requestedSort;
  const minPrice = currency?(q.minPrice || ''):'';
  const maxPrice = currency?(q.maxPrice || ''):'';
  const minRating = q.minRating || '';

  // ── FILTERS ─────────────────────────────────────────────────────────────
  // Structural filters and the free-text predicate are composed separately, so
  // the typo-tolerant fallback below can REPLACE the text predicate (AND-ing a
  // second text condition onto a zero-match query would still be zero).
  const baseWhere = ["p.status = 'published'", 'p.deleted_at IS NULL'];
  const baseParams: any[] = [];
  const region=regionalCatalogueSql(q.country);
  if(region)baseWhere.push(region.slice(5));
  const priceFilter = budgetFilter(budget);
  if (priceFilter.sql) {
    baseWhere.push(priceFilter.sql);
    baseParams.push(...priceFilter.params);
  }

  // AUDIT 2026-11-26: filters compared the raw string to the stored slug, so a
  // hand-typed or bookmarked `/products?brand=Muji` (capital M) matched nothing
  // while `brand=muji` returned six products. Slugs are case-insensitive
  // identifiers; the comparison must be too.
  const facets=refine(q.refinements);
  baseWhere.push(...facets.sql);
  baseParams.push(...facets.params);
  if (category) {
    const slug = category.trim().toLowerCase();
    // Match the header's full department scope, including products filed only
    // under a subcategory. UNION makes the traversal terminate even on cycles.
    const subtree = `WITH RECURSIVE subtree(id) AS (
      SELECT id FROM categories WHERE LOWER(slug) = ?
      UNION
      SELECT child.id FROM categories child JOIN subtree ON child.parent_id = subtree.id
    ) SELECT id FROM subtree`;
    baseWhere.push(`(p.category_id IN (${subtree}) OR p.subcategory_id IN (${subtree}))`);
    baseParams.push(slug, slug);
  }
  if (brand) {
    // Slug OR exact display name, case-insensitively: `/products?brand=Le Creuset`
    // is a link a person might type or share, and it used to return nothing.
    // Resolve the small brand table once, not a brand join for every
    // product candidate. IN also preserves duplicate display-name matches
    // and excludes NULL/orphan brand IDs just like the original LEFT JOIN.
    baseWhere.push('p.brand_id IN (SELECT id FROM brands WHERE LOWER(slug) = ? OR LOWER(name) = ?)');
    const normalised = brand.trim().toLowerCase();
    baseParams.push(normalised, normalised);
  }
  if (q.featured === 'true') baseWhere.push('p.is_featured = 1');
  if (q.trending === 'true') baseWhere.push('p.is_trending = 1');
  if (q.editors_pick === 'true') baseWhere.push('p.is_editors_pick = 1');
  // AUDIT 2026-11-26: `?min_price=abc` was parsed to NaN and pushed into the SQL,
  // which quietly emptied the catalogue — an invalid filter must be IGNORED, not
  // applied as "match nothing". A value that is present and numeric still filters.
  const finite = (raw?: string): number | null => {
    if (!raw) return null;
    if (!/^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(raw.trim())) return null;
    const value = Number(raw);
    return Number.isFinite(value) ? value : null;
  };
  const minPriceValue = finite(minPrice);
  const maxPriceValue = finite(maxPrice);
  const minRatingValue = finite(minRating);
  if (currency&&(minPriceValue!==null || maxPriceValue!==null || ['price_asc','price_desc'].includes(sort))){
    baseWhere.push('p.current_price > 0','UPPER(p.currency)=?');baseParams.push(currency);
  }
  if (minPriceValue !== null) {
    baseWhere.push('p.current_price >= ?');
    baseParams.push(minPriceValue);
  }
  if (maxPriceValue !== null) {
    baseWhere.push('p.current_price <= ?');
    baseParams.push(maxPriceValue);
  }
  if (minRatingValue !== null) {
    baseWhere.push('p.rating >= ?');
    baseParams.push(minRatingValue);
  }

  const composeWhere = (text?: { sql: string; params: any[] }) => {
    const clauses = text ? [...baseWhere, text.sql] : [...baseWhere];
    const values = text ? [...baseParams, ...text.params] : [...baseParams];
    return { sql: `WHERE ${clauses.join(' AND ')}`, params: values };
  };

  const intent = productTypeIntent(search, true);
  const shelf=authoredSearchShelf(search);
  const likeText = search
    ? authoredShelfFilter(search) ?? productTypeFilter(search, false, originalSearch) ?? {
        sql: "(p.name LIKE ? ESCAPE '!' OR b.name LIKE ? ESCAPE '!')",
        params: [searchPattern(search), searchPattern(search)],
      }
    : undefined;

  const outfit = atelierMatches(category, search, q.atelier);
  let whereState = composeWhere(outfit?.filter ?? likeText);

  // Every ordering ends with p.id. Without a tiebreaker the database may return
  // ties in any order it likes — SQLite happened to use insertion order, Postgres
  // does not — so a catalogue seeded in one transaction could list its products
  // differently on every request. This is a tiebreaker, not a new sort: the
  // primary key only decides between rows the chosen sort cannot separate.
  let orderBy = 'ORDER BY p.created_at DESC, p.id ASC';
  switch (sort) {
    case 'price_asc': orderBy = 'ORDER BY CASE WHEN p.current_price > 0 THEN 0 ELSE 1 END, p.current_price ASC, p.id ASC'; break;
    case 'price_desc': orderBy = 'ORDER BY p.current_price DESC, p.id ASC'; break;
    case 'rating': orderBy = 'ORDER BY p.rating DESC, p.id ASC'; break;
    case 'popular': orderBy = 'ORDER BY p.click_count DESC, p.id ASC'; break;
    case 'featured': orderBy = 'ORDER BY p.is_featured DESC, p.created_at DESC, p.id ASC'; break;
    case 'name_asc': orderBy = 'ORDER BY p.name ASC, p.id ASC'; break;
    case 'oldest': orderBy = 'ORDER BY p.created_at ASC, p.id ASC'; break;
  }

  const rankSearch = sort === 'relevance' && search && !outfit;
  if (rankSearch) orderBy = `ORDER BY CASE WHEN LOWER(p.name)=LOWER(?) THEN 0 WHEN p.name LIKE ? ESCAPE '!' THEN 1 WHEN b.name LIKE ? ESCAPE '!' THEN 2 ELSE 3 END, ${SEARCH_PHOTO_ORDER}, p.published_at DESC, p.id ASC`;
  const rankByLook = sort === 'newest' && outfit && outfit.rank.length > 0;
  if (rankByLook) orderBy = 'ORDER BY ' + outfit.rank.join(', ') + ', p.created_at DESC, p.id ASC';

  const runCount = (state: { sql: string; params: any[] }) =>
    db.prepare(`
      SELECT COUNT(*) as total FROM products p
      ${search || outfit ? 'LEFT JOIN brands b ON p.brand_id = b.id' : ''}
      ${state.sql}
    `).get(...state.params) as any;

  // For normal refinements scan the matching titles once. Rank compact IDs,
  // then load the wide product/brand records only for the visible page.
  const narrow = facets.sql.length > 0 && !brand && !search && !outfit && sort === 'newest'
    && Number.isSafeInteger(requestedPage) && requestedPage <= 1000000 && process.env.DB_BACKEND !== 'postgres';
  const windowPage = narrow ? db.prepare(`
    SELECT p.id, COUNT(*) OVER () AS matched
    FROM products p ${whereState.sql} ${orderBy}
    LIMIT ? OFFSET ?
  `).all(...whereState.params, limit, (requestedPage - 1) * limit) as {id:string;matched:number}[] : null;
  // An out-of-range request still needs the original count to clamp the page.
  let countResult = windowPage && (windowPage.length || requestedPage === 1)
    ? {total: windowPage[0]?.matched ?? 0} : runCount(whereState);

  /**
   * TYPO-TOLERANT FALLBACK (2026-11-19, owner: "what if customer enter any
   * spellings wrongly?"). The exact LIKE pass runs first, unmodified. Only if
   * it found NOTHING does the catalogue get ranked by edit-distance similarity
   * (bounded: 500 candidates, whole published set on this site) and the text
   * predicate swapped for the matched ids. Structural filters stay applied.
   */
  let fuzzy = Boolean(countResult.total && knownSearchCorrection(budget?.term || typed));
  let suggestion: string | null = fuzzy ? knownSearchCorrection(budget?.term || typed) : null;
  let fuzzyRank: string[] = [];

  if (!shelf && !outfit && search && countResult.total === 0) {
    // The same bounded pool /api/search uses (src/lib/search-candidates.ts): a
    // small catalogue scans everything; a large one scans a relevance-filtered
    // slice — the arbitrary LIMIT-500-with-no-ORDER-BY this replaced silently
    // hid any product past row 500 for a misspelt query, the exact defect the
    // /api/search route was fixed for on 2026-11-19.
    const publishedRows = (db.prepare(
      `SELECT COUNT(*) AS n FROM products WHERE status = 'published' AND deleted_at IS NULL`,
    ).get() as { n: number }).n;
    const typeGate = productTypeFilter(search, true);
    const poolQuery = (predicate: { sql: string; params: string[] } | null) => {
      const constraints = [typeGate, predicate].filter((f): f is { sql: string; params: string[] } => f !== null);
      const state = composeWhere(constraints.length ? {
        sql: constraints.map((f) => f.sql).join(' AND '),
        params: constraints.flatMap((f) => f.params),
      } : undefined);
      return db.prepare(`
        SELECT p.id, p.name, p.tags, p.short_description, b.name as brand_name
        FROM products p LEFT JOIN brands b ON p.brand_id = b.id
        ${state.sql}
        LIMIT ${FUZZY_POOL_LIMIT}
      `).all(...state.params) as any[];
    };
    const pool = buildFuzzyPool(db as unknown as PoolDb, publishedRows, [...parseQuery(search).content, ...(intent?.type ?? [])], poolQuery) as any[];
    const searchable = (row: any) => `${row.name} ${row.brand_name || ''}`;
    let hits = rankByFuzzy(search, pool, searchable, 40);
    if (!hits.length && !intent && !budget) hits = rankByFuzzy(search, pool, searchable, 40, { relax: true });
    if (hits.length) {
      fuzzyRank = hits.map((h) => (h.item as any).id as string);
      whereState = composeWhere({
        sql: `p.id IN (${fuzzyRank.map(() => '?').join(',')})`,
        params: fuzzyRank,
      });
      countResult = runCount(whereState);
      fuzzy = true;
      // Rank before SQL LIMIT/OFFSET, not after selecting an arbitrary page.
      orderBy = `ORDER BY CASE p.id ${fuzzyRank.map((_, index) => `WHEN ? THEN ${index}`).join(' ')} ELSE ${fuzzyRank.length} END, p.id ASC`;
      const vocabulary = pool.flatMap((row) => [
        ...foldWords(row.name),
        ...foldWords(row.brand_name || ''),
      ]);
      suggestion = suggestTerm(search, Array.from(new Set(vocabulary)));
    }
  }

  // Clamp past-the-end pages to the last real page: /products?page=999 renders
  // page N with 200 (and the page's own canonical), never an empty grid.
  const totalPages = Math.max(1, Math.ceil(countResult.total / limit));
  const page = Math.min(requestedPage, totalPages);
  const offset = (page - 1) * limit;

  const visible = windowPage?.length ? windowPage.map(row => row.id) : null;
  if (visible) {
    whereState = {sql: `WHERE p.status='published' AND p.deleted_at IS NULL AND p.id IN (${visible.map(()=>'?').join(',')})`, params: visible};
  }
  // On the ordinary unfiltered newest page, select compact primary keys
  // first. The old query joined and sorted wide product records for every
  // candidate, even though only one page is returned. Keep this bounded
  // fast path separate from relevance, outfit ranking and all refinements.
  // The subquery and outer sort use the exact same created/id tiebreaker;
  // the existing count and clamped offset are unchanged.
  const compactNewestPage = baseWhere.length === (region?3:2) && !search && !outfit && !visible
    && sort === 'newest' && process.env.DB_BACKEND?.toLowerCase() !== 'postgres';
  const listingWhere = compactNewestPage
    ? `WHERE p.id IN (
        SELECT id FROM products WHERE status = 'published' AND deleted_at IS NULL${regionalCatalogueSql(q.country,'')}
        ORDER BY created_at DESC, id ASC LIMIT ? OFFSET ?
      )`
    : whereState.sql;
  const listingParams = compactNewestPage
    ? [limit, offset]
    : [...whereState.params, ...(fuzzyRank.length ? fuzzyRank : rankByLook ? outfit.values : rankSearch ? [search, searchPattern(search), searchPattern(search)] : []), limit, visible ? 0 : offset];
  const products = windowPage && !countResult.total ? [] : db.prepare(`
    SELECT p.*, b.name as brand_name, b.slug as brand_slug,
           c.name as category_name, c.slug as category_slug,
           sc.name as subcategory_name, sc.slug as subcategory_slug
    FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN categories sc ON p.subcategory_id = sc.id
    ${listingWhere}
    ${orderBy}
    ${compactNewestPage ? '' : 'LIMIT ? OFFSET ?'}
  `).all(...listingParams);

  // Only publicProducts projects rows to the browser. Do not decode
  // discarded import JSON here. A single malformed gallery used to take
  // down the entire result page, including all unrelated products.
  const parsed = products as Record<string, unknown>[];

  // A fuzzy result set is ordered by similarity, not by the visitor's chosen
  // sort — SQL's IN() does not preserve order, so re-order here.
  const ordered = fuzzy && fuzzyRank.length
    ? [...parsed].sort((a: any, b: any) => fuzzyRank.indexOf(a.id) - fuzzyRank.indexOf(b.id))
    : parsed;

  return {
    products: publicProducts(ordered.map(listingPhoto(db))),
    fuzzy,
    suggestion,
    pagination: {
      page,
      limit,
      total: countResult.total,
      totalPages,
    },
    total: countResult.total,
  };
}

/**
 * Filter facets for the server-rendered filter bar. Public-safe columns
 * only (id/name/slug/parent linkage — no admin fields).
 */
type Facets = {categories: any[]; brands: any[]; hasPrice: boolean; hasRating: boolean};
type FacetEntry={revision:number;until:number;value:Facets};
const facetCache = new WeakMap<object,Map<string,FacetEntry>>();

export function getFilterFacets(country?:string|null): Facets {
  ensureDbReady();
  const db = getDb();
  const revision = getCatalogueRevision(db);
  const region=regionalCatalogueSql(country,''), currency=marketPriceCurrency(country),key=region+String(currency);
  const cache=facetCache.get(db)??new Map<string,FacetEntry>();
  const prior=cache.get(key);
  if (prior && revision === prior.revision && prior.until > Date.now()) return prior.value;
  // A FACET IS A FILTER, NOT A TAXONOMY BROWSER.
  //
  // A category or brand that holds no live product is not offered: clicking it
  // can only ever produce "No products found" — a dead control wearing a
  // filter's clothes. Two visible symptoms this fixes: an emptied catalogue
  // advertising sixteen departments and five brands over an empty grid, and
  // the AS-1 parking anchor ("Legacy Storage (Parked)") appearing as a
  // department (it holds no products, so it falls out here without a special
  // case).
  //
  // DELIBERATELY NOT FILTERED BY ROUTE: legacy categories are parked (their
  // /category/* route 404s) but some still hold live products, and those
  // products ARE in the grid. The filter mirrors the catalogue, not the route
  // tree — excluding them here would hide the products' only facet.
  const categories = db.prepare(`
    WITH RECURSIVE live(id) AS (
      SELECT category_id FROM products WHERE status = 'published' AND deleted_at IS NULL${region} AND category_id IS NOT NULL
      UNION
      SELECT subcategory_id FROM products WHERE status = 'published' AND deleted_at IS NULL${region} AND subcategory_id IS NOT NULL
      UNION
      SELECT parent_id FROM categories JOIN live ON categories.id = live.id WHERE parent_id IS NOT NULL
    )
    SELECT c.id, c.name, c.slug, c.parent_id, pc.name as parent_name
    FROM categories c
    LEFT JOIN categories pc ON c.parent_id = pc.id
    WHERE c.id IN (SELECT id FROM live) AND c.slug <> '__parked-legacy__'
    ORDER BY c.sort_order, c.name
  `).all();
  const brands = db.prepare(`
    SELECT id, name, slug FROM brands
    WHERE id IN (
      SELECT brand_id FROM products
      WHERE status = 'published' AND deleted_at IS NULL${region} AND brand_id IS NOT NULL
    )
    ORDER BY name
  `).all();
  // OWNER CONTRACT (honesty): this catalogue carries no prices and no ratings —
  // every row is NULL on both columns, deliberately. A control that sorts by a
  // null column, or filters on a rating that cannot exist, is a promise the
  // site cannot keep. The facets therefore report whether ANY published row
  // carries each value, and the UI renders the control only when the data is
  // real. Import priced/rated rows and the controls appear on their own.
  // `IS NOT NULL` was the wrong question. Both columns are declared
  // `REAL DEFAULT 0` (src/lib/schema.ts), so an imported row that carries no
  // price and no rating is 0, not NULL — the probe reported every row as both
  // priced and rated, switched the price and rating controls on, and sorted the
  // catalogue with a thousand zero-price rows first. Ask whether a row carries a
  // USABLE value instead: a positive price, a positive rating.
  const probe = db.prepare(
    `SELECT
       SUM(CASE WHEN UPPER(currency)=? AND COALESCE(current_price, 0) > 0 THEN 1 ELSE 0 END) AS priced,
       SUM(CASE WHEN COALESCE(rating, 0) > 0 THEN 1 ELSE 0 END) AS rated
     FROM products WHERE status = 'published' AND deleted_at IS NULL${region}`,
  ).get(currency??'') as { priced: number | null; rated: number | null };
  const value = {
    categories,
    brands,
    hasPrice: Number(probe?.priced ?? 0) > 0,
    hasRating: Number(probe?.rated ?? 0) > 0,
  };
  if (revision !== null) {
    cache.set(key,{revision,until:Date.now()+30_000,value});facetCache.set(db,cache);
  }
  return value;
}
