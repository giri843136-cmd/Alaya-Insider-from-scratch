import {buyingNotes} from './buying-notes';
/**
 * THE ONE SITEMAP LIST.
 *
 * Every promoted surface is a consumer of the same predicates: the promotion
 * gate (category-promotion.ts), the product visibility rule (published, not
 * deleted, named) and the collection/comparison liveness checks below. This file
 * is that list; `src/app/sitemap.xml/route.ts` decides how to SHIP it and
 * `src/app/sitemap/[id]/route.ts` ships the later pages.
 *
 * WHY IT IS A LIST AND NOT A PAGE (owner, 2026-11-27: "in future we will add
 * products upto 2L it should handle everything perfectly"):
 *
 * A sitemap file may hold 50,000 URLs and Google ignores everything past that.
 * Two lakh products in one response was a 34 MB file with 200,013 <url> entries —
 * silently invalid, so the catalogue would stop being indexed exactly when it
 * started to matter. Next's metadata route cannot split a sitemap, so the list
 * moved here and the route handlers do the splitting.
 */
import type { SitemapEntry } from './sitemap-xml';
import { countLiveComparisonProducts } from './comparison-liveness';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getPromotableCategorySlugs, hasLiveProduct, getLiveCategoryIndex } from '@/lib/category-promotion';
import { PARKED_ANCHOR } from '@/lib/taxonomy-v1';
import { isoDateTime } from '@/lib/structured-data';
import { getCatalogueRevision } from './catalogue-revision';
import { canonicalFor, usableCanonical } from './seo';
import { editorialCanonical, preserveRetailerCanonicals } from './storefront-settings';


// UNIT Y2 (owner-authorized hotfix, 2026-09-28): this file READS THE
// DATABASE, and Next prerendered it at BUILD time — the build process then
// executed the whole boot chain (W's category migration = the first
// unconditional DB write in that path) and the host build died writing the
// live prod DB. force-dynamic keeps next build from ever executing it; the
// sitemap regenerates per request (revalidate governs the framework cache;
// the hcdn edge no-stores everything regardless — TASK 11 verdict).

/**
 * A crawler asks for the index, then every shard — five full catalogue reads in a
 * row at two lakh products (9.5 s each, measured). The list is identical for all
 * of them, so it is held for SIXTY SECONDS in this process. Nothing about "what is
 * published" changes within a minute of itself, and a sitemap that lags a minute
 * behind an admin save is exactly what the old 5-minute `revalidate` promised.
 */
const CACHE_TTL_MS = 60_000;
let cached: { at: number; entries: SitemapEntry[]; revision: number | null; preserve: boolean } | null = null;

/** Tests (and any caller that needs the truth right now) can drop the cache. */
export function clearSitemapCache(): void {
  cached = null;
}

export function buildSitemapEntries(): SitemapEntry[] {
  ensureDbReady();
  const db = getDb();
  // Production only: the guard tests rewrite the catalogue directly and expect
  // the sitemap to follow immediately, and a dev server is small anyway.
  const cacheable = process.env.NODE_ENV === 'production';
  const revision = getCatalogueRevision(db);
  const preserve = preserveRetailerCanonicals();
  if (cacheable && cached && cached.revision === revision && cached.preserve === preserve && Date.now() - cached.at < CACHE_TTL_MS) return cached.entries;
  let entries = buildUncached(db, preserve);
  let settledRevision = getCatalogueRevision(db);
  // If an admin write lands while the sitemap is being assembled, rebuild once
  // against the newer committed state rather than caching a mixed list.
  if (settledRevision !== revision) {
    entries = buildUncached(db, preserve);
    settledRevision = getCatalogueRevision(db);
  }
  if (cacheable) cached = { at: Date.now(), entries, revision: settledRevision, preserve };
  return entries;
}

function buildUncached(db: ReturnType<typeof getDb>, preserve: boolean): SitemapEntry[] {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com';

  const entries: SitemapEntry[] = [
    { url: canonicalFor('/'), changeFrequency: 'daily', priority: 1 },
    { url: `${baseUrl}/products`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/categories`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/journal`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/looks`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/showroom`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/collections`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/brands`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/about`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/contact`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${baseUrl}/affiliate-disclosure`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/privacy-policy`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/terms`, changeFrequency: 'monthly', priority: 0.3 },
  ];

  for(const g of buyingNotes)entries.push({url:baseUrl+'/buying-guides/'+g.slug,changeFrequency:'monthly',priority:0.7});

  // Products
  // Nameless rows are not shoppable (their page answers 404), so they must not
  // be advertised to crawlers — a sitemap entry that 404s is a soft-404 signal.
  const products = db.prepare(
    "SELECT slug, updated_at, canonical_url,global_market_scope FROM products WHERE status = 'published' AND deleted_at IS NULL AND TRIM(COALESCE(name, '')) != '' ORDER BY slug"
  ).all() as any[];
  products.forEach(p => {
    // Product metadata and sitemap must prefer the same URL. Never advertise
    // a duplicate whose effective editorial canonical points elsewhere.
    const own = canonicalFor(`/product/${p.slug}`);
    const effective = p.global_market_scope==='us_only'?null:usableCanonical(editorialCanonical(p.slug, p.canonical_url, preserve) as string | null);
    if (effective && effective !== own) return;
    entries.push({
      url: own,
      lastModified: isoDateTime(p.updated_at),
      changeFrequency: 'weekly',
      priority: 0.8,
    });
  });

  // Categories — hierarchical URLs. P8 (owner ruling): a page is sitemapped
  // only when it returns rows. UNIT L (2026-09-26): the gate is now THE ONE
  // shared predicate (src/lib/category-promotion.ts) — the same function the
  // homepage showcase, header nav and footer read — so the four surfaces can
  // never disagree again (the P8 contradiction class is removed, not fixed).
  //
  // UNIT AH / X6 (owner ruling, 2026-09-29): "a category page enters the
  // sitemap if and only if it carries >=1 live published product in its
  // subtree, AT ANY DEPTH." The old emission walked exactly two levels with
  // an inline direct-rows count, so LIVE depth-3 pages
  // (/category/main/sub/sub — e.g. home-kitchen/home/* with demo rows) were
  // absent while their products were inside the sitemap. The walk below is
  // depth-independent and reads, PER LEVEL, exactly what that level's page
  // guard reads (category/[...slug]/page.tsx AD3): getPromotableCategorySlugs
  // for mains, hasLiveProduct for every sub. Sitemap membership therefore
  // EQUALS the page's own indexability by construction — the crawl-order
  // sanity clause (no entry resolves to a noindex page) is a property of the
  // code shape, not a filter bolted on. Legacy URLs and redirect-enders
  // cannot appear: only real main/sub/sub… chains are walked.
  // ONE index for the whole walk: hasLiveProduct() per subcategory used to build
  // it again for every row (452 categories x 27 ms at 200,000 products = the
  // sitemap's 9.5 seconds).
  const liveIndex = getLiveCategoryIndex();
  const promotable = getPromotableCategorySlugs(liveIndex);
  const levelQuery = (parentId: string | null) =>
    parentId === null
      ? db.prepare('SELECT c.id, c.slug, c.updated_at FROM categories c WHERE c.parent_id IS NULL ORDER BY c.sort_order').all() as any[]
      : db.prepare('SELECT c.id, c.slug, c.updated_at FROM categories c WHERE c.parent_id = ? ORDER BY c.sort_order').all(parentId) as any[];
  // TRAVERSAL is unconditional (an empty mid must not block reaching its live
  // leaf); EMISSION is per-node by that node's own page guard.
  const walk = (parentId: string | null, segsSoFar: string[]): void => {
    for (const c of levelQuery(parentId)) {
      // UNIT AS-1: the parked anchor is storage — never sitemapped, and its
      // whole subtree rides this skip (children are only reached via roots).
      if (parentId === null && c.slug === PARKED_ANCHOR) continue;
      const isMain = parentId === null;
      const live = isMain ? promotable.has(c.slug) : hasLiveProduct(c.slug, liveIndex);
      const segs = [...segsSoFar, c.slug];
      if (live) {
        entries.push({
          url: `${baseUrl}/category/${segs.join('/')}`,
          lastModified: isoDateTime(c.updated_at),
          changeFrequency: 'weekly',
          priority: isMain ? 0.7 : 0.6,
        });
      }
      walk(c.id, segs);
    }
  };
  walk(null, []);

  // Articles
  const articles = db.prepare("SELECT slug, updated_at FROM articles WHERE status = 'published' AND deleted_at IS NULL").all() as any[];
  articles.forEach(a => {
    entries.push({
      url: `${baseUrl}/journal/${a.slug}`,
      lastModified: isoDateTime(a.updated_at),
      changeFrequency: 'weekly',
      priority: 0.7,
    });
  });

  // Collections — P8: only collections that actually return rows. An active
  // collection with zero members renders an honest empty state but is a thin
  // page in the index.
  const collections = db.prepare(`
    SELECT co.slug, co.updated_at FROM collections co
    WHERE co.is_active = 1
      AND EXISTS (
        SELECT 1 FROM collection_products cp
        JOIN products p ON p.id = cp.product_id
        WHERE cp.collection_id = co.id
          AND p.status = 'published' AND p.deleted_at IS NULL
      )
  `).all() as any[];
  collections.forEach(c => {
    entries.push({
      url: `${baseUrl}/collections/${c.slug}`,
      changeFrequency: 'weekly',
      priority: 0.6,
    });
  });

  // Brands — P8-1: every brand page with at least one published product.
  // The gate is the brand page's own query (brand_id + published + alive),
  // so a sitemapped brand page always renders rows and a zero-product brand
  // (thin page under Amazon policy) is never emitted.
  const brands = db.prepare(`
    SELECT b.slug, b.updated_at FROM brands b
    WHERE EXISTS (
      SELECT 1 FROM products p
      WHERE p.brand_id = b.id AND p.status = 'published' AND p.deleted_at IS NULL
    )
    ORDER BY b.name
  `).all() as any[];
  brands.forEach(b => {
    entries.push({
      url: `${baseUrl}/brand/${b.slug}`,
      lastModified: isoDateTime(b.updated_at),
      changeFrequency: 'weekly',
      priority: 0.7,
    });
  });

  // Comparisons — P8-1: pages rendering two or more LIVE products. The live
  // count mirrors what the comparison page renders after its own filter
  // (published + not soft-deleted) — a comparison whose members died is
  // excluded here rather than left as an empty shell in the index.
  const comparisons = db.prepare("SELECT slug, product_ids, updated_at FROM comparisons WHERE status = 'published'").all() as any[];
  const liveCount = db.prepare("SELECT COUNT(*) AS cnt FROM products WHERE id = ? AND status = 'published' AND deleted_at IS NULL");
  comparisons.forEach(cmp => {
    const live = countLiveComparisonProducts(cmp.product_ids, id => ((liveCount.get(id) as any)?.cnt ?? 0) > 0);
    if (live >= 2) {
      entries.push({
        url: `${baseUrl}/compare/${cmp.slug}`,
        lastModified: isoDateTime(cmp.updated_at),
        changeFrequency: 'weekly',
        priority: 0.6,
      });
    }
  });

  return entries;
}
