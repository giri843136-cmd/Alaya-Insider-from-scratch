import { MetadataRoute } from 'next';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getPromotableCategorySlugs } from '@/lib/category-promotion';

export const revalidate = 300; // Regenerate sitemap every 5 minutes

// UNIT Y2 (owner-authorized hotfix, 2026-09-28): this file READS THE
// DATABASE, and Next prerendered it at BUILD time — the build process then
// executed the whole boot chain (W's category migration = the first
// unconditional DB write in that path) and the host build died writing the
// live prod DB. force-dynamic keeps next build from ever executing it; the
// sitemap regenerates per request (revalidate governs the framework cache;
// the hcdn edge no-stores everything regardless — TASK 11 verdict).
export const dynamic = 'force-dynamic';

export default function sitemap(): MetadataRoute.Sitemap {
  ensureDbReady();
  const db = getDb();
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://alayainsider.com';

  const entries: MetadataRoute.Sitemap = [
    { url: baseUrl, changeFrequency: 'daily', priority: 1 },
    { url: `${baseUrl}/products`, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/categories`, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${baseUrl}/journal`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${baseUrl}/collections`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/brands`, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${baseUrl}/about`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${baseUrl}/contact`, changeFrequency: 'monthly', priority: 0.4 },
    { url: `${baseUrl}/affiliate-disclosure`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/privacy-policy`, changeFrequency: 'monthly', priority: 0.3 },
    { url: `${baseUrl}/terms`, changeFrequency: 'monthly', priority: 0.3 },
  ];

  // Products
  const products = db.prepare("SELECT slug, updated_at FROM products WHERE status = 'published' AND deleted_at IS NULL").all() as any[];
  products.forEach(p => {
    entries.push({
      url: `${baseUrl}/product/${p.slug}`,
      lastModified: p.updated_at,
      changeFrequency: 'weekly',
      priority: 0.8,
    });
  });

  // Categories — hierarchical URLs. P8 (owner ruling): a page is sitemapped
  // only when it returns rows. UNIT L (2026-09-26): the gate is now THE ONE
  // shared predicate (src/lib/category-promotion.ts) — the same function the
  // homepage showcase, header nav and footer read — so the four surfaces can
  // never disagree again (the P8 contradiction class is removed, not fixed).
  const promotable = getPromotableCategorySlugs();
  const mainCats = db.prepare(
    'SELECT c.id, c.slug, c.updated_at FROM categories c WHERE c.parent_id IS NULL ORDER BY c.sort_order'
  ).all() as any[];
  mainCats.filter((c: any) => promotable.has(c.slug)).forEach((c: any) => {
    entries.push({
      url: `${baseUrl}/category/${c.slug}`,
      lastModified: c.updated_at,
      changeFrequency: 'weekly',
      priority: 0.7,
    });
    // Only include subcategories that have at least 1 published product
    const subs = db.prepare(`
      SELECT s.slug, s.updated_at FROM categories s
      WHERE s.parent_id = ?
        AND (SELECT COUNT(*) FROM products p WHERE (p.category_id = s.id OR p.subcategory_id = s.id) AND p.status = 'published' AND p.deleted_at IS NULL) > 0
      ORDER BY s.sort_order
    `).all(c.id) as any[];
    subs.forEach((s: any) => {
      entries.push({
        url: `${baseUrl}/category/${c.slug}/${s.slug}`,
        lastModified: s.updated_at,
        changeFrequency: 'weekly',
        priority: 0.6,
      });
    });
  });

  // Articles
  const articles = db.prepare("SELECT slug, updated_at FROM articles WHERE status = 'published' AND deleted_at IS NULL").all() as any[];
  articles.forEach(a => {
    entries.push({
      url: `${baseUrl}/journal/${a.slug}`,
      lastModified: a.updated_at,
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
      lastModified: b.updated_at,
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
    let ids: string[] = [];
    try { ids = JSON.parse(cmp.product_ids || '[]'); } catch { ids = []; }
    const live = ids.reduce((n, id) => n + ((liveCount.get(id) as any)?.cnt ?? 0), 0);
    if (live >= 2) {
      entries.push({
        url: `${baseUrl}/compare/${cmp.slug}`,
        lastModified: cmp.updated_at,
        changeFrequency: 'weekly',
        priority: 0.6,
      });
    }
  });

  return entries;
}
