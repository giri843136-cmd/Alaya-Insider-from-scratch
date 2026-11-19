import { v4 as uuid } from 'uuid';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { publicProducts } from '@/lib/public-product';
import {
  stripTitleClaims,
  stripExcerptClaims,
  hasArticleTestBasis,
  hasComparativeBasis,
  yearTitleIsRefreshed,
} from '@/lib/seo';

/**
 * ONE search implementation, two callers: the JSON API (used by the command
 * palette) and the /search page (server-rendered).
 *
 * 2026-11-19 (Amazon-grammar pass): /search used to be a client component that
 * fetched this logic after a debounce — which meant the served HTML contained
 * zero results, nothing to index, and a blank flash on every query. The query
 * now runs in the RSC render, so results, counts and links are in the first
 * response and survive with JavaScript switched off.
 */

export interface SiteSearchResult {
  products: any[];
  articles: any[];
  categories: any[];
}

const EMPTY: SiteSearchResult = { products: [], articles: [], categories: [] };

export async function runSiteSearch(q: string, store: string): Promise<SiteSearchResult> {
  const term = (q || '').trim();
  if (term.length < 2) return EMPTY;

  ensureDbReady();
  const db = getDb();
  const s = `%${term}%`;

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
    LIMIT 8
  `).all(s, s, s, s);

  // Geo-aware enrichment: India → .in/₹, US → .com/$ (fallback .in), others → .in + OneLink.
  const enriched = await enrichProductsWithLivePrice(rawProducts as any[], store as any);
  // Public allow-list: the page consumes the same shape as /api/products.
  const products = publicProducts(enriched);

  const articles = db.prepare(`
    SELECT id, title, slug, excerpt, featured_image, updated_at, test_method,
           test_period, reviewer_name, reviewer_date, verdict
    FROM articles
    WHERE (title LIKE ? OR content LIKE ? OR excerpt LIKE ?)
      AND status = 'published' AND deleted_at IS NULL
    LIMIT 5
  `).all(s, s, s);

  // UNIT V1 (owner ruling, 2026-09-26): the search surface renders a.title and
  // a.excerpt raw, so this payload IS the emission boundary — every emitted
  // title carries the gated strings. Same basis rule as the detail pages.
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

  // Log search (unchanged behaviour, one implementation).
  db.prepare('INSERT INTO search_logs (id, query, results_count) VALUES (?, ?, ?)')
    .run(uuid(), term, products.length + gatedArticles.length + categories.length);

  return { products, articles: gatedArticles, categories };
}
