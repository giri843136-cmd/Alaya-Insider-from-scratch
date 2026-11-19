import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { v4 as uuid } from 'uuid';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import { publicProducts } from '@/lib/public-product';
import { stripTitleClaims, stripExcerptClaims, hasArticleTestBasis, hasComparativeBasis, yearTitleIsRefreshed } from '@/lib/seo';

export async function GET(req: NextRequest) {
  ensureDbReady();
  const params = new URL(req.url).searchParams;
  const q = params.get('q') || '';
  // 2026-11-19 commerce chrome: the header's search field carries the
  // department scope a storefront's "All" dropdown promises. The scope is a
  // real subtree filter (the department and everything under it) — never a
  // cosmetic label.
  const dept = params.get('dept') || '';
  if (!q || q.length < 2) {
    return NextResponse.json({ products: [], articles: [], categories: [] });
  }

  const db = getDb();
  const s = `%${q}%`;

  let deptIds: string[] = [];
  if (dept) {
    deptIds = (db.prepare(`
      WITH RECURSIVE tree(id) AS (
        SELECT id FROM categories WHERE slug = ?
        UNION ALL
        SELECT c.id FROM categories c JOIN tree t ON c.parent_id = t.id
      ) SELECT id FROM tree
    `).all(dept) as any[]).map((r) => r.id);
    // An unknown scope matches nothing rather than silently searching everything.
    if (deptIds.length === 0) deptIds = ['\u0000none'];
  }
  const deptClause = deptIds.length
    ? `AND p.category_id IN (${deptIds.map(() => '?').join(',')})`
    : '';

  const rawProducts = db.prepare(`
    SELECT p.id, p.name, p.slug, p.primary_image, p.image_alt, p.short_description,
           p.seo_title, p.seo_description, p.cta_text, p.published_at, p.is_featured,
           p.is_trending, p.is_editors_pick,
           p.global_affiliate_url, p.india_affiliate_url, p.us_affiliate_url, p.affiliate_url,
           b.name as brand_name
    FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    WHERE (p.name LIKE ? OR b.name LIKE ? OR p.tags LIKE ? OR p.short_description LIKE ?)
      AND p.status = 'published' AND p.deleted_at IS NULL
      ${deptClause}
    LIMIT 8
  `).all(s, s, s, s, ...deptIds);

  // Geo-aware enrichment: India → .in/₹, US → .com/$ (fallback .in), others → .in + OneLink.
  const geo = resolveVisitorStore(req.headers);
  const enriched = await enrichProductsWithLivePrice(rawProducts as any[], geo.store);
  // Public allow-list: search responses expose the same shape as /api/products.
  const products = publicProducts(enriched);

  const articles = db.prepare(`
    SELECT id, title, slug, excerpt, featured_image, updated_at, test_method,
           test_period, reviewer_name, reviewer_date, verdict
    FROM articles
    WHERE (title LIKE ? OR content LIKE ? OR excerpt LIKE ?)
      AND status = 'published' AND deleted_at IS NULL
    LIMIT 5
  `).all(s, s, s);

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

  const categories = db.prepare(`
    SELECT id, name, slug FROM categories WHERE name LIKE ? LIMIT 5
  `).all(s);

  // Log search
  db.prepare('INSERT INTO search_logs (id, query, results_count) VALUES (?, ?, ?)')
    .run(uuid(), q, products.length + gatedArticles.length + categories.length);

  return NextResponse.json({ products, articles: gatedArticles, categories });
}
