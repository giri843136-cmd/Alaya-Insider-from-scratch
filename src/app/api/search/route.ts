import { wardrobePieces } from '@/lib/outfits';
import { parseBudget, budgetFilter } from '@/lib/search-budget';
import { getSearchCatalog } from '@/lib/search-index';
import {listingPhoto} from '@/lib/supplier-photo-lookup';
import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { v4 as uuid } from 'uuid';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import { publicProducts } from '@/lib/public-product';
import { stripTitleClaims, stripExcerptClaims, hasArticleTestBasis, hasComparativeBasis, yearTitleIsRefreshed } from '@/lib/seo';
import { rankByFuzzy, suggestQuery, foldWords, parseQuery } from '@/lib/fuzzy-match';
import { FUZZY_POOL_LIMIT, buildFuzzyPool, type PoolDb } from '@/lib/search-candidates';
import { giftIdeas, relaxedQueries } from '@/lib/search-relax';
import { attachCheckedPrices } from '@/lib/checked-price';
import { normalizeSearchInput, searchPattern } from '@/lib/search-input';
import { expandSearchAliases, knownSearchCorrection } from '@/lib/search-aliases';
import { collapseSynonymousWords } from '@/lib/search-synonyms';
import { SEARCH_CONFIRMED_ORDER, SEARCH_PHOTO_ORDER, authoredShelfFilter, authoredSearchShelf, productTypeFilter, productTypeIntent, productTypeMatchesName } from '@/lib/product-search-relevance';
import { rateLimit, getClientIP } from '@/lib/rate-limit';
import { recordSearchLog } from '@/lib/search-logging';
import { serviceUnavailable } from '@/lib/api-failure';
import { logEvent } from '@/lib/log';

/**
 * Part 10 fix: a database outage used to surface as a 500 with an EMPTY body.
 * The handler now runs behind this shape-preserving guard.
 */
export async function GET(req: NextRequest): Promise<Response> {
  try {
    const first = await handleSearch(req);
    return await helpEmptySearch(req, first);
  } catch (error) {
    logEvent('error', 'api.search.failed', { route: 'api.search', error });
    return serviceUnavailable({ products: [], articles: [], categories: [], fuzzy: false, suggestion: null });
  }
}

/**
 * A shopper's sentence that matched nothing gets one more honest try: a gift
 * query becomes a few named product searches, anything else is shortened and
 * the response says which words were left out. An answer that already holds
 * products is returned untouched.
 */
async function helpEmptySearch(req: NextRequest, first: Response): Promise<Response> {
  if (first.status !== 200) return first;
  const payload = await first.clone().json();
  const typed = normalizeSearchInput(new URL(req.url).searchParams.get('q')).query;
  if (payload.products.length || typed.length < 3) return first;
  const term = payload.budget?.term || typed;
  const gift = giftIdeas(term);
  if (gift) {
    const shelves = [];
    for (const idea of gift.terms) {
      const found = await (await handleSearch(req, idea, 6)).json();
      if (!found.fuzzy && found.products.length) shelves.push({ idea, products: found.products });
    }
    // One from each shelf in turn, so the first screen shows real variety.
    const products: { slug: string }[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < 6; i++) for (const shelf of shelves) {
      const item = shelf.products[i];
      if (item && !seen.has(item.slug)) { seen.add(item.slug); products.push(item); }
    }
    if (products.length) return NextResponse.json({ ...payload, products, fuzzy: false, suggestion: null,
      gift: { recipient: gift.recipient, terms: shelves.map(shelf => shelf.idea) } });
  }
  for (const option of relaxedQueries(term)) {
    const found = await (await handleSearch(req, option.term)).json();
    if (found.products.length) return NextResponse.json({ ...found, suggestion: null, relaxed: option });
  }
  return first;
}

/** `term` replaces the typed words (never the budget) for a follow-up pass; it is not logged or rate limited again. */
async function handleSearch(req: NextRequest, term?: string, size?: number) {
  ensureDbReady();
  // AUDIT 2026-11-26: this endpoint was the last unauthenticated route with no
  // limiter. Every search runs a LIKE pass, may scan 500 rows in JS, and writes
  // a search_logs row — so an open loop both costs CPU and grows the table.
  // 60/min per IP sits far above a human's typing and far below a script's.
  const rl = term ? null : rateLimit(`search:${getClientIP(req)}`, 60, 60000);
  if (rl && !rl.allowed) {
    // Same shape as an empty response so the client's error path (which keys on
    // the HTTP status) shows "try again" rather than a parse failure.
    return NextResponse.json(
      { products: [], articles: [], categories: [], fuzzy: false, suggestion: null },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }
  const url = new URL(req.url);
  // One normalization door (see src/lib/search-input.ts): trims the spaces a
  // phone keyboard or a paste adds, collapses runs, drops control characters
  // and caps the length. The visitor's spelling is never rewritten here.
  // Shorthand the visitor typed ("b&o") is expanded to the words the catalogue
  // actually holds, before the LIKE pass, so both search and suggest agree.
  const geo = resolveVisitorStore(req.headers);
  const typed = normalizeSearchInput(url.searchParams.get('q')).query;
  const budget = parseBudget(typed, geo.store);
  const filter = budgetFilter(budget);
  const originalQuery = expandSearchAliases(term || budget?.term || typed);
  const q = collapseSynonymousWords(originalQuery);
  // JOB A (owner, 2026-11-20): the search-scope dropdown names a department
  // slug; the filter must cover that department's WHOLE subtree, so it walks
  // categories.parent_id recursively rather than matching one id.
  const dept = (url.searchParams.get('dept') || '').trim();
  if (q.length < 2) {
    // Same shape as a real response: the client can render the "type at least
    // two characters" state without guessing which fields exist.
    return NextResponse.json({ products: [], articles: [], categories: [], fuzzy: false, suggestion: null });
  }

  /**
   * `?limit=` was accepted by every caller and ignored by this route: the exact
   * pass hardcoded `LIMIT 8` and the fuzzy merge hardcoded `slice(0, 8)`, so a
   * request for 3 products returned 6. One clamped value now feeds all three
   * places.
   *
   * 2026-12-25 (owner: "showing only 8 products — make it better"): the default
   * is the sanctioned ceiling, 24 — the whole honest shelf for the query, not
   * the first eight rows. The ceiling matches the other public discovery
   * endpoints so a single request can never ask the price enricher for the whole
   * catalogue. Rows past the ceiling are still one click away — the /search page
   * always links to the full grid.
   */
  const limitParam = Number.parseInt(url.searchParams.get('limit') || '', 10);
  const limit = Number.isFinite(limitParam) && limitParam > 0 ? Math.min(limitParam, 24) : size ?? 24;

  const db = getDb();
  const s = searchPattern(q);

  const deptCte = dept
    ? `WITH RECURSIVE dept_tree(id) AS (
         SELECT id FROM categories WHERE slug = ? AND parent_id IS NULL
         UNION
         SELECT c.id FROM categories c JOIN dept_tree d ON c.parent_id = d.id
       )`
    : '';
  const deptFilter = dept
    ? ` AND (p.category_id IN (SELECT id FROM dept_tree) OR p.subcategory_id IN (SELECT id FROM dept_tree))`
    : '';
  const intent = productTypeIntent(q, true);
  const shelf=authoredSearchShelf(q);
  const exactText = authoredShelfFilter(q) ?? productTypeFilter(q, false, originalQuery) ?? {
    sql: "(p.name LIKE ? ESCAPE '!' OR b.name LIKE ? ESCAPE '!')",
    params: [s, s],
  };
  const productParams = [...(dept ? [dept] : []), ...exactText.params];

  // Fuzzy fallback (2026-11-19, owner: "what if customer enter any spellings
  // wrongly?"): the exact LIKE pass runs first and is untouched. Only when it
  // comes back thin does the typo-tolerant pass run — over a bounded candidate
  // set (the whole published catalogue up to 500 rows, which is this site's
  // size by an order of magnitude), ranked in JS. No index, no dependency.
  const PRODUCT_COLUMNS = `
           p.id, p.name, p.slug, p.availability, p.primary_image, p.gallery_images, p.image_alt, p.short_description,
           p.seo_title, p.seo_description, p.cta_text, p.published_at, p.is_featured,
           p.is_trending, p.is_editors_pick,
           p.global_affiliate_url, p.india_affiliate_url, p.us_affiliate_url, p.affiliate_url,
           b.name as brand_name, p.tags`;

  let rawProducts = db.prepare(`
    ${deptCte}
    SELECT ${PRODUCT_COLUMNS}
    FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    WHERE ${exactText.sql}
      AND p.status = 'published' AND p.deleted_at IS NULL${deptFilter}${filter.sql ? ' AND ' + filter.sql : ''}
    ORDER BY CASE WHEN LOWER(p.name)=LOWER(?) THEN 0 WHEN (' ' || p.name) LIKE ? ESCAPE '!' THEN 1
      WHEN b.name LIKE ? ESCAPE '!' THEN 2 WHEN p.name LIKE ? ESCAPE '!' THEN 3 ELSE 4 END, ${SEARCH_CONFIRMED_ORDER}, ${SEARCH_PHOTO_ORDER}, p.published_at DESC, p.id ASC
    LIMIT ${limit}
  `).all(...productParams,...filter.params,q,'% '+s.slice(1),s,s);

  // The UI's sentence ("No exact match — showing close matches") is about the
  // PRODUCT set: a perfectly exact product search must never be labelled fuzzy
  // because an article or a department happened to fuzzy-match.
  let productsFuzzy = Boolean(rawProducts.length && knownSearchCorrection(term || budget?.term || typed));
  let secondaryFuzzy = false;
  let suggestion: string | null = productsFuzzy ? knownSearchCorrection(term || budget?.term || typed) : null;

  // Only an EMPTY exact result earns a "close matches" claim. Softening a
  // working search (1 exact hit → also show 3 near ones) would dilute the
  // answer and make the UI's sentence untrue.
  if (!shelf && rawProducts.length === 0 && foldWords(q).length > 0) {
    /**
     * SCALE FIX (2026-11-19 audit): this used to be `LIMIT 500` with no
     * ordering — at 200k products an arbitrary slice, so a product past the
     * first 500 rows could never be found by a typo. Now the pool is either the
     * whole catalogue (when it is small enough to be) or a relevance-filtered
     * slice; see src/lib/search-candidates.ts for the measurements.
     */
    const publishedRows = (db.prepare(
      `SELECT COUNT(*) AS n FROM products WHERE status = 'published' AND deleted_at IS NULL`,
    ).get() as { n: number }).n;
    const typeGate = productTypeFilter(q, true);
    const poolQuery = (predicate: { sql: string; params: string[] } | null) =>
      db.prepare(`
        ${deptCte}
        SELECT ${PRODUCT_COLUMNS}
        FROM products p
        LEFT JOIN brands b ON p.brand_id = b.id
        WHERE p.status = 'published' AND p.deleted_at IS NULL${deptFilter}${filter.sql ? ' AND ' + filter.sql : ''}
          ${typeGate ? `AND ${typeGate.sql}` : ''}
          ${predicate ? `AND ${predicate.sql}` : ''}
        LIMIT ${FUZZY_POOL_LIMIT}
      `).all(...(dept ? [dept] : []), ...filter.params, ...(typeGate?.params ?? []), ...(predicate ? predicate.params : []));

    const words = [...parseQuery(q).content, ...(intent?.type ?? [])];
    // One candidate-pool implementation with the /products grid (src/lib/search-candidates.ts):
    // a small catalogue scans everything, a large one scans a bounded, relevance-filtered slice.
    const candidates = buildFuzzyPool(db as unknown as PoolDb, publishedRows, words, poolQuery);

    const searchable = (row: any) => `${row.name} ${row.brand_name || ''}`;
    // Strict pass first: every meaningful word must land. Only if that finds
    // nothing does the relaxed pass run — a shopper who typed one wrong word
    // alongside three right ones still deserves the four-word product
    // ("away carry on cabin" → Away Carry-On), and relaxed hits score at half
    // weight so they can never outrank a strict match.
    let hits = rankByFuzzy(q, candidates as any[], searchable, limit);
    if (!hits.length && !intent && !budget) hits = rankByFuzzy(q, candidates as any[], searchable, limit, { relax: true });
    if (hits.length) {
      const seen = new Set((rawProducts as any[]).map((r) => r.id));
      const merged = [...(rawProducts as any[])];
      for (const hit of hits) if (!seen.has((hit.item as any).id)) merged.push(hit.item);
      rawProducts = merged.slice(0, limit);
      productsFuzzy = true;
      const vocab = (candidates as any[]).flatMap((row) => [
        ...foldWords(row.name),
        ...foldWords(row.brand_name || ''),
      ]);
      // The whole phrase, corrected only where it needed correcting.
      suggestion = suggestQuery(q, Array.from(new Set(vocab)));
    }
  }

  // Geo-aware enrichment: India → .in/₹, US → .com/$ (fallback .in), others → .in + OneLink.

  const enriched = await enrichProductsWithLivePrice(rawProducts as any[], geo.store);
  // Public allow-list: search responses expose the same shape as /api/products.
  const products = publicProducts(attachCheckedPrices(db, enriched).map(listingPhoto(db)), ['checked_price']);

  // Ask the outfit builder about this bounded shelf only. Never expose the
  // underlying market flags, retailer destinations or private product IDs.
  const candidates = products.filter(p => p.primary_image && p.availability !== 'out_of_stock');
  if (candidates.length) {
    const pieces = wardrobePieces(db, candidates.map(p => p.slug));
    const eligible = new Set(pieces.map(piece => piece.slug));
    for (const product of candidates) {
      if (eligible.has(product.slug)) product.styleable = true;
    }
  }

  let articles = db.prepare(`
    SELECT id, title, slug, excerpt, featured_image, updated_at, test_method,
           test_period, reviewer_name, reviewer_date, verdict
    FROM articles
    WHERE (title LIKE ? ESCAPE '!' OR content LIKE ? ESCAPE '!' OR excerpt LIKE ? ESCAPE '!')
      AND status = 'published' AND deleted_at IS NULL
    LIMIT 5
  `).all(s, s, s);

  // Do not invent vaguely similar secondary content for a known product type,
  // or when a real product shelf already answers the shopper.
  if ((articles as any[]).length === 0 && !intent && !shelf && products.length === 0) {
    const pool = db.prepare(`
      SELECT id, title, slug, excerpt, featured_image, updated_at, test_method,
             test_period, reviewer_name, reviewer_date, verdict
      FROM articles WHERE status = 'published' AND deleted_at IS NULL LIMIT 200
    `).all();
    articles = rankByFuzzy(q, pool as any[], (a: any) => `${a.title} ${a.excerpt || ''}`, 5).map(
      (hit) => hit.item
    );
    if ((articles as any[]).length) secondaryFuzzy = true;
  }

  // UNIT V1 (owner ruling, 2026-09-26): the search PAGE renders a.title and
  // a.excerpt raw, so the public payload IS the emission boundary — every
  // emitted title surface carries the gated strings. Same basis rule as the
  // detail pages: the five fields restore experiential/judgment wording, a
  // comparative test_method restores superlatives, a year survives only a
  // real editorial refresh. The response keeps the page's exact shape
  // (title/excerpt already gated — no client change needed).
  const gatedArticles = articles.map((a: any) => ({
    id: a.id,
    slug: a.slug,
    featured_image: a.featured_image,
    title: stripTitleClaims(a.title || '', {
      judgmentBasis: hasArticleTestBasis(a),
      testBasis: hasArticleTestBasis(a),
      comparativeBasis: hasComparativeBasis(a.test_method),
      editorialRefresh: yearTitleIsRefreshed(a.title || '', a.updated_at),
    }).title,
    excerpt: hasArticleTestBasis(a) ? (a.excerpt || '') : stripExcerptClaims(a.excerpt || '').excerpt,
  }));

  let categories = db.prepare(`
    SELECT id, name, slug FROM categories WHERE name LIKE ? ESCAPE '!' LIMIT 5
  `).all(s);

  if ((categories as any[]).length === 0 && !intent && !shelf && products.length === 0) {
    const pool = db.prepare(`SELECT id, name, slug FROM categories LIMIT 500`).all();
    categories = rankByFuzzy(q, pool as any[], (c: any) => c.name, 5).map((hit) => hit.item);
    if ((categories as any[]).length) secondaryFuzzy = true;
  }

  if(shelf) categories=dept&&dept!==shelf.departmentSlug?[]:(categories as {slug:string}[]).filter(c=>c.slug===shelf.slug);
  if (intent) categories = (categories as {name:string}[]).filter((c) => productTypeMatchesName(q, c.name, null, true, originalQuery, c.name, true));

  // Search analytics is privacy-filtered and best-effort; cleanup is bounded
  // and never makes the customer-facing search response fail.
  if (categories.length) {
    const visible = new Set(getSearchCatalog(db as unknown as Parameters<typeof getSearchCatalog>[0]).categories.map(c => c.slug));
    categories = (categories as {slug:string}[]).filter(c => visible.has(c.slug));
  }
  if (!term) recordSearchLog(db, typed, products.length);

  // `fuzzy` tells the UI to say "no exact match — showing close matches".
  // It is derived from the response, never from the client's guess, so the
  // sentence can never appear over an exact result set.
  // Exact products mean an exact search: the flag describes the products, and
  // only when there are none does a fuzzy article/department get to speak.
  const fuzzy = productsFuzzy || (products.length === 0 && secondaryFuzzy);
  return NextResponse.json({ products, articles: gatedArticles, categories, fuzzy, suggestion, ...(budget ? {budget} : {}) });
}
