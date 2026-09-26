import { notFound } from 'next/navigation';
import { headers } from 'next/headers';
import { canonicalMeta, ogMeta, stripTitleClaims, hasJudgmentBasis, hasComparativeBasis, hasArticleTestBasis, yearTitleIsRefreshed, safeProductDescription } from '@/lib/seo';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import Breadcrumbs from '@/components/public/Breadcrumbs';
import ProductCard from '@/components/public/ProductCard';
import NewsletterBox from '@/components/public/NewsletterBox';
import ProductCTA from './ProductCTA';
import PaidLinkTag from '@/components/public/PaidLinkTag';
import { enrichProductsWithLivePrice } from '@/lib/amazon-price';
import { resolveVisitorStore } from '@/lib/geo';
import { buildProductSchema } from '@/lib/product-schema';
import type { Metadata } from 'next';

// Geo-aware rendering (visitor store) requires per-request evaluation.
export const dynamic = 'force-dynamic';

async function getProduct(slug: string) {
  ensureDbReady();
  const db = getDb();
  const product = db.prepare(`SELECT p.*, b.name as brand_name, b.slug as brand_slug, c.name as category_name, c.slug as category_slug, sc.name as subcategory_name
    FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id LEFT JOIN categories sc ON p.subcategory_id = sc.id
    WHERE p.slug = ? AND p.status = 'published' AND p.deleted_at IS NULL`).get(slug) as any;
  if (!product) return null;

  // Safely parse JSON fields — handles double-stringified data
  const safeParse = (val: any, fallback: any = []) => {
    if (Array.isArray(val)) return val;
    if (typeof val !== 'string' || !val) return fallback;
    try {
      const parsed = JSON.parse(val);
      if (typeof parsed === 'string') {
        try { return JSON.parse(parsed); } catch { return fallback; }
      }
      return parsed;
    } catch { return fallback; }
  };

  const related = db.prepare(`SELECT p.*, b.name as brand_name, c.name as category_name FROM products p LEFT JOIN brands b ON p.brand_id = b.id LEFT JOIN categories c ON p.category_id = c.id
    WHERE p.category_id = ? AND p.id != ? AND p.status = 'published' AND p.deleted_at IS NULL LIMIT 4`).all(product.category_id, product.id);

  // Geo-aware: India → .in; any detected non-India country → .com (or a
  // .com fallback when no US listing); undetected visitors → .in.
  const hdrs = await headers();
  const geo = resolveVisitorStore(hdrs);

  // Main product + related in one enrichment pass (batched, 1h cache, graceful fallback)
  const [mainEnriched, relatedWithPrices] = await Promise.all([
    enrichProductsWithLivePrice([product], geo.store),
    enrichProductsWithLivePrice(related as any[], geo.store),
  ]);
  const enriched = mainEnriched[0];

  return {
    geo,
    product: {
      ...product,
      benefits: safeParse(product.benefits),
      pros: safeParse(product.pros),
      cons: safeParse(product.cons),
      tags: safeParse(product.tags),
      specifications: safeParse(product.specifications, {}),
      // TASK 4: no live_* fields are passed to the page — the enricher is a
      // no-op until an official price source is approved for display.
      live_store: enriched.live_store,
      amazon_url: enriched.amazon_url,
      amazon_in_url: enriched.amazon_in_url,
      amazon_us_url: enriched.amazon_us_url,
    },
    related: relatedWithPrices,
  };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await getProduct(slug);
  if (!data) return { title: 'Product Not Found' };
  const p = data.product;
  // TASK 15 (owner disposition 2026-09-23): generated titles carry no review
  // claim the row cannot support. Judgment claims survive only when the row has
  // opinion basis (why_we_recommend/buying_advice/pros+cons/best_for);
  // experiential claims ("Honest Review", "tested", "we recommend") are never
  // emittable today — the schema has no basis fields for them.
  // UNIT V1: the title follows the basis rule — an emitted title carries a
  // claim only when the basis it needs exists (experiential/judgment → the
  // five fields; superlative/buy-it-for-life → a comparative test_method; a
  // year → a real editorial refresh). The bare product name emits when the
  // claim segment drops; no descriptor is invented.
  const titleBasis = {
    judgmentBasis: hasJudgmentBasis(p),
    testBasis: hasArticleTestBasis(p),
    comparativeBasis: hasComparativeBasis(p.test_method),
    editorialRefresh: yearTitleIsRefreshed(p.seo_title || '', p.updated_at),
  };
  const rawTitle = p.seo_title || `${p.name} — Alaya Insider`;
  const { title } = stripTitleClaims(rawTitle, titleBasis);
  // UNIT R: the description strings route through the SAME shared gate as the
  // titles — one implementation (stripProductDescriptionClaims over the TASK
  // 15 regexes), applied to the composed meta source and the visible short
  // description. An emptied description emits NOTHING (undefined), the
  // unspecified state — Google then writes its own snippet (owner-informed).
  const { metaDescription } = safeProductDescription(p);
  return {
    title,
    description: metaDescription || undefined,
    ...canonicalMeta(`/product/${slug}`),
    ...ogMeta({
      path: `/product/${slug}`,
      title,
      description: metaDescription || undefined,
      rowImage: p.primary_image,
    }),
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await getProduct(slug);
  if (!data) notFound();
  const { product, related, geo } = data;
  const isAvailable = product.status === 'published';
  // UNIT R: the visible strings pass the SAME shared display gate as the head
  // (one decision for every emitted product description). An emptied field
  // renders nothing — the unspecified state, exactly as the article path does.
  const safeDescription = safeProductDescription(product);
  const disclosure = (() => { const db = getDb(); return (db.prepare("SELECT value FROM site_settings WHERE key = 'affiliate_disclosure'").get() as any)?.value || ''; })();

  return (
    <div className="max-w-content mx-auto px-4 sm:px-6 py-8">
      <Breadcrumbs items={[
        { label: 'Products', href: '/products' },
        ...(product.category_name ? [{ label: product.category_name, href: `/category/${product.category_slug}` }] : []),
        { label: product.name },
      ]} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 mb-12">
        {/* Image */}
        <div className="aspect-square bg-ivory rounded-xl overflow-hidden">
          {product.primary_image ? (
            <img src={product.primary_image} alt={product.image_alt || product.name} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-gray-200">
              <svg className="w-20 h-20" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
            </div>
          )}
        </div>

        {/* Details */}
        <div>
          {product.brand_name && <p className="text-xs font-medium text-warm uppercase tracking-wider mb-2">{product.brand_name}</p>}
          <h1 className="text-2xl sm:text-3xl font-semibold text-accent mb-3">{product.name}</h1>

          {!isAvailable && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6">
              <p className="text-sm text-amber-800 font-medium">Currently unavailable</p>
              <p className="text-sm text-amber-600 mt-1">Check back later or view similar products below.</p>
            </div>
          )}

          {safeDescription.description && <p className="text-gray-600 leading-relaxed mb-6">{safeDescription.description}</p>}

          {safeDescription.whyWeRecommend && (
            <div className="bg-ivory rounded-lg p-5 mb-6">
              <h2 className="text-sm font-semibold text-accent mb-2">Why We Recommend It</h2>
              <p className="text-sm text-gray-600 leading-relaxed">{safeDescription.whyWeRecommend}</p>
            </div>
          )}

          {product.best_for && (
            <div className="mb-5"><h3 className="text-sm font-semibold text-accent mb-1">Best For</h3><p className="text-sm text-gray-600">{product.best_for}</p></div>
          )}

          {product.benefits.length > 0 && (
            <div className="mb-6"><h3 className="text-sm font-semibold text-accent mb-2">Key Benefits</h3>
              <ul className="space-y-1">{product.benefits.map((b: string, i: number) => <li key={i} className="flex items-start gap-2 text-sm text-gray-600"><span className="text-sage mt-0.5">✓</span> {b}</li>)}</ul>
            </div>
          )}

          {/* Destination Selector — client boundary gets an explicit allow-list:
              the raw DB row (current_price, rating, review_count, …) must never
              be serialized into the RSC flight payload (TASK 4). */}
          {isAvailable && (
            <ProductCTA product={{
              id: product.id,
              india_active: product.india_active,
              global_active: product.global_active,
              india_affiliate_url: product.india_affiliate_url,
              us_affiliate_url: product.us_affiliate_url,
              global_affiliate_url: product.global_affiliate_url,
              amazon_in_url: product.amazon_in_url,
              amazon_us_url: product.amazon_us_url,
              amazon_url: product.amazon_url,
              live_store: product.live_store,
            }} />
          )}
          <PaidLinkTag className="mt-1" />
        </div>
      </div>

      {/* Pros / Cons */}
      {(product.pros.length > 0 || product.cons.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-14">
          {product.pros.length > 0 && (
            <div className="bg-sage/5 rounded-lg p-6 border border-sage/10">
              <h3 className="text-sm font-semibold text-sage mb-3">What We Like</h3>
              <ul className="space-y-2">{product.pros.map((p: string, i: number) => <li key={i} className="flex items-start gap-2 text-sm text-gray-600"><span className="text-sage mt-0.5">+</span> {p}</li>)}</ul>
            </div>
          )}
          {product.cons.length > 0 && (
            <div className="bg-red-50/50 rounded-lg p-6 border border-red-100/50">
              <h3 className="text-sm font-semibold text-red-700/70 mb-3">What to Know</h3>
              <ul className="space-y-2">{product.cons.map((c: string, i: number) => <li key={i} className="flex items-start gap-2 text-sm text-gray-600"><span className="text-red-400 mt-0.5">−</span> {c}</li>)}</ul>
            </div>
          )}
        </div>
      )}

      {product.buying_advice && (
        <div className="bg-ivory rounded-lg p-6 mb-14 max-w-narrow">
          <h2 className="text-base font-semibold text-accent mb-2">Buying Advice</h2>
          <p className="text-sm text-gray-600 leading-relaxed">{product.buying_advice}</p>
        </div>
      )}

      {related.length > 0 && (
        <div className="mb-14">
          <h2 className="text-lg font-semibold text-accent mb-6">You May Also Like</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {related.map((p: any) => <ProductCard key={p.id} product={p} />)}
          </div>
        </div>
      )}

      {disclosure && (
        <div className="bg-gray-50 rounded-lg p-4 mb-8">
          <p className="text-xs text-gray-400">{disclosure}</p>
        </div>
      )}

      <NewsletterBox source="product_page" compact />

      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(buildProductSchema(product)) }} />
    </div>
  );
}
